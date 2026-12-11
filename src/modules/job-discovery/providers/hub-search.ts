import { createHash } from "node:crypto";
import { z } from "zod";
import { jobSchema, type Job, type JobSearchParams } from "@/modules/job-discovery/schemas";

const searchResponse = z.object({
  provider: z.string(),
  execution: z.object({ id: z.uuid() }).optional(),
  results: z.array(z.object({
    url: z.url(),
    title: z.string().min(1),
    snippet: z.string(),
    publishedAt: z.string().optional(),
  })),
});
const discoverySources = z.object({ items: z.array(z.object({
  url: z.url(), title: z.string(), provider: z.string().optional(),
  feedbackRef: z.object({ searchId: z.uuid(), url: z.url() }).optional(),
})) });

function publishedVacancy(url: URL) {
  const hostname = url.hostname.replace(/^www\./, "");
  const pathname = url.pathname;
  if (hostname === "weworkremotely.com") return /^\/remote-jobs\/[^/]+\/?$/.test(pathname) && !pathname.endsWith(".rss");
  if (hostname.endsWith(".greenhouse.io")) return /\/jobs\/\d+\/?$/.test(pathname);
  if (["jobs.lever.co", "jobs.ashbyhq.com"].includes(hostname)) return /^\/[^/]+\/[a-f0-9-]{36}\/?$/i.test(pathname);
  if (hostname === "apply.workable.com") return /\/j\/[a-z0-9-]+\/?$/i.test(pathname);
  if (hostname.startsWith("careers.") || hostname.endsWith(".myworkdayjobs.com")) {
    return /\/(?:job|jobs)\/.+\/(?:\d+|[^/]*_R\d+)\/?$/i.test(pathname);
  }
  return false;
}

export function createHubSearchProvider() {
  const base = process.env.SEARCH_HUB_URL;
  const key = process.env.SEARCH_HUB_API_KEY;
  if (!base || !key) return null;
  const endpoint = new URL("/api/search", base);
  if (endpoint.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(endpoint.hostname)) {
    throw new Error("SEARCH_HUB_URL precisa usar HTTPS");
  }

  return {
    async search(params: JobSearchParams) {
      const query = [
        "job vacancy career", params.query, params.company, params.location,
        params.work_mode?.replaceAll("_", " "), params.employment_type?.replaceAll("_", " "),
      ].filter(Boolean).join(" ").slice(0, 500);
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, options: { maxResults: Math.min(params.limit, 50) } }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`Free Search Hub respondeu HTTP ${response.status}`);
      const { provider, results, execution } = searchResponse.parse(await response.json());
      const time = new Date().toISOString();
      const excluded = (params.exclude_keywords ?? []).map(keyword => keyword.trim().toLowerCase()).filter(Boolean);
      const discovered = await fetch(new URL("/api/sources?status=available&minScore=70&limit=12", endpoint), {
        headers: { Authorization: `Bearer ${key}` }, redirect: "error", signal: AbortSignal.timeout(4000),
      }).then(async response => {
        if (!response.ok) { await response.body?.cancel(); return []; }
        return discoverySources.parse(await response.json()).items;
      }).catch(() => []);
      const fromSearch = results.map(result => ({ ...result, provider, searchId: execution?.id, feedbackUrl: result.url }));
      const fromDiscovery = discovered.map(source => ({
        ...source, snippet: "", publishedAt: undefined, provider: source.provider ?? "discovery",
        searchId: source.feedbackRef?.searchId, feedbackUrl: source.feedbackRef?.url,
      }));
      const seen = new Set<string>();
      const valid = [...fromDiscovery, ...fromSearch].flatMap(result => {
        const url = new URL(result.url);
        const text = `${result.title} ${result.snippet}`.toLowerCase();
        if (url.protocol !== "https:" || !publishedVacancy(url) || seen.has(result.url) ||
            excluded.some(keyword => text.includes(keyword))) return [];
        seen.add(result.url);
        return [jobSchema.parse({
          id: crypto.randomUUID(), source_id: null,
          external_id: createHash("sha256").update(result.url).digest("hex").slice(0, 32),
          source_url: result.url, title: result.title.slice(0, 500), description: result.snippet,
          company: null, location: null, work_mode: null, employment_type: null,
          salary_text: null, salary_min: null, salary_max: null, salary_currency: null,
          structured_data: { hub_provider: result.provider, hub_search_id: result.searchId, hub_feedback_url: result.feedbackUrl },
          published_at: result.publishedAt ?? null,
          expires_at: null, first_seen_at: time, last_seen_at: time,
        })];
      });
      return valid.slice(0, params.limit);
    },
  };
}

export async function reportHubConversions(candidates: Job[], saved: Job[]) {
  const base = process.env.SEARCH_HUB_URL;
  const key = process.env.SEARCH_HUB_API_KEY;
  if (!base || !key) return;
  const endpoint = new URL("/api/feedback", base);
  if (endpoint.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(endpoint.hostname)) return;
  const savedUrls = new Set(saved.map(job => job.source_url));
  const items = candidates.flatMap(job => {
    const searchId = job.structured_data?.hub_search_id;
    const url = job.structured_data?.hub_feedback_url;
    return typeof searchId === "string" && typeof url === "string" && savedUrls.has(job.source_url)
      ? [{ searchId, url, status: "converted" }] : [];
  }).slice(0, 50);
  if (!items.length) return;
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ items }), signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.warn(`Free Search Hub feedback HTTP ${response.status}`);
    await response.body?.cancel();
  } catch { console.warn("Free Search Hub feedback indisponível"); }
}
