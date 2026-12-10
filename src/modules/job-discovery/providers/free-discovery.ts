import { Job, JobSearchParams } from "@/modules/job-discovery/schemas";
import { createBraveSearchProvider } from "./brave-search";

const REQUEST_TIMEOUT = 15_000;
const RATE_LIMIT_MS = 1_000;
const MAX_RESULTS_PER_SOURCE = 20;

interface FeedItem {
  title: string;
  url: string;
  description?: string | null;
  publishedAt?: string | null;
  externalId?: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractText(xml: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(regex);
  if (!match) return null;
  return match[1].replace(/<[^>]*>/g, "").replace(/&\w+;/g, "").trim() || null;
}

function extractAttribute(xml: string, tag: string, attr: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']*)["']`, "i");
  const match = xml.match(regex);
  return match ? match[1] : null;
}

function parseRss(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const itemBlocks = xml.match(/<item[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  for (const block of itemBlocks) {
    const title = extractText(block, "title");
    const link = extractAttribute(block, "link", "href") ?? extractText(block, "link");
    const description = extractText(block, "description");
    const pubDate = extractText(block, "pubDate");
    const guid = extractText(block, "guid");
    if (!title || !link) continue;
    items.push({
      title,
      url: link,
      description,
      publishedAt: pubDate,
      externalId: guid ?? link,
    });
  }
  return items;
}

function parseAtom(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const entryBlocks = xml.match(/<entry[^>]*>[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of entryBlocks) {
    const title = extractText(block, "title");
    const link = extractAttribute(block, "link", "href");
    const description = extractText(block, "summary") ?? extractText(block, "content");
    const published = extractText(block, "published") ?? extractText(block, "updated");
    const id = extractText(block, "id");
    if (!title || !link) continue;
    items.push({
      title,
      url: link,
      description,
      publishedAt: published,
      externalId: id ?? link,
    });
  }
  return items;
}

function detectFeedType(xml: string): "rss" | "atom" | "unknown" {
  const lower = xml.toLowerCase().trim();
  if (lower.startsWith("<?xml")) {
    const afterDecl = lower.substring(lower.indexOf("?>") + 2);
    if (afterDecl.includes("<rss")) return "rss";
    if (afterDecl.includes("<feed")) return "atom";
  }
  if (lower.includes("<rss")) return "rss";
  if (lower.includes("<feed")) return "atom";
  return "unknown";
}

function normalizeDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  } catch {
    return null;
  }
}

function hashExternalId(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) {
    const char = url.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

export class FreeDiscoveryProvider {
  private sources: string[];
  private delayBetweenRequests: number;

  constructor(sources: string[], options?: { delayBetweenRequests?: number }) {
    this.sources = sources;
    this.delayBetweenRequests = options?.delayBetweenRequests ?? RATE_LIMIT_MS;
  }

  async search(_params: JobSearchParams): Promise<Job[]> {
    void _params;
    const allJobs: Job[] = [];

    for (const sourceUrl of this.sources) {
      try {
        await sleep(this.delayBetweenRequests);
        const jobs = await this.fetchSource(sourceUrl);
        allJobs.push(...jobs);
      } catch (error) {
        console.error(`Falha ao descobrir vagas em ${sourceUrl}:`, error instanceof Error ? error.message : String(error));
      }
    }

    return allJobs.slice(0, MAX_RESULTS_PER_SOURCE);
  }

  private async fetchSource(sourceUrl: string): Promise<Job[]> {
    const response = await fetch(sourceUrl, {
      method: "GET",
      headers: {
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
        "User-Agent": "JobAgentAI/1.0 (discovery; contact: admin@jobagent.ai)",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const xml = await response.text();
    const type = detectFeedType(xml);
    const items: FeedItem[] = type === "rss" ? parseRss(xml) : type === "atom" ? parseAtom(xml) : [];

    return items.map((item) => ({
      id: crypto.randomUUID(),
      source_id: null,
      external_id: hashExternalId(item.externalId ?? item.url),
      source_url: item.url,
      title: item.title.slice(0, 500),
      company: null,
      description: item.description ?? null,
      location: null,
      work_mode: null,
      employment_type: null,
      salary_text: null,
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      structured_data: {
        source: "free-discovery",
        source_url: sourceUrl,
        published_at_raw: item.publishedAt,
      },
      published_at: normalizeDate(item.publishedAt),
      expires_at: null,
      status: "active",
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      match_score: null,
      match_reasons: [],
    }));
  }
}

export function createFreeDiscoveryProvider(sources?: string[]): FreeDiscoveryProvider {
  const defaultSources = sources ?? [
    "https://weworkremotely.com/remote-jobs.rss",
  ];
  return new FreeDiscoveryProvider(defaultSources);
}

type JobDiscoveryProvider = {
  search(params: JobSearchParams): Promise<Job[]>;
};

export function createDiscoveryProvider(): JobDiscoveryProvider {
  const brave = createBraveSearchProvider();
  if (brave) {
    return brave;
  }
  return createFreeDiscoveryProvider();
}
