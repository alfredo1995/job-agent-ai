import { createHash } from "node:crypto";
import { z } from "zod";
import { jobSchema, type JobSearchParams } from "@/modules/job-discovery/schemas";

const searchResponse = z.object({
  provider: z.string(),
  results: z.array(z.object({
    url: z.url(),
    title: z.string().min(1),
    snippet: z.string(),
    publishedAt: z.string().optional(),
  })),
});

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
      const { provider, results } = searchResponse.parse(await response.json());
      const time = new Date().toISOString();
      const excluded = (params.exclude_keywords ?? []).map(keyword => keyword.trim().toLowerCase()).filter(Boolean);
      return results.flatMap(result => {
        const url = new URL(result.url);
        const text = `${result.title} ${result.snippet}`.toLowerCase();
        if (!["http:", "https:"].includes(url.protocol) || excluded.some(keyword => text.includes(keyword))) return [];
        return [jobSchema.parse({
          id: crypto.randomUUID(), source_id: null,
          external_id: createHash("sha256").update(result.url).digest("hex").slice(0, 32),
          source_url: result.url, title: result.title.slice(0, 500), description: result.snippet,
          company: null, location: null, work_mode: null, employment_type: null,
          salary_text: null, salary_min: null, salary_max: null, salary_currency: null,
          structured_data: { hub_provider: provider }, published_at: result.publishedAt ?? null,
          expires_at: null, first_seen_at: time, last_seen_at: time,
        })];
      });
    },
  };
}
