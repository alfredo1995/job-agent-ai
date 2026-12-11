import { Job, JobSearchParams } from "@/modules/job-discovery/schemas";
import { createBraveSearchProvider } from "./brave-search";
import { createHubSearchProvider } from "./hub-search";

const REQUEST_TIMEOUT = 15_000;
const RATE_LIMIT_MS = 1_000;
const MAX_RESULTS_PER_SOURCE = 100;
const MAX_RESULTS_PER_FEED = 25;

interface FeedItem {
  title: string;
  url: string;
  description?: string | null;
  publishedAt?: string | null;
  externalId?: string | null;
  company?: string | null;
  location?: string | null;
  employmentType?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Decodifica entidades HTML uma única vez (&amp; por último para não
// decodificar em cadeia) e remove tags substituindo por espaço — sem isso,
// URLs perdem o "&" dos query params e descrições ganham artefatos como
// "strongHeadquarters" (tag removida sem separador).
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function stripTags(text: string): string {
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function extractText(xml: string, tag: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(regex);
  if (!match) return null;
  let content = match[1];
  const cdata = content.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  if (cdata) content = cdata[1];
  const cleaned = stripTags(decodeEntities(content));
  return cleaned || null;
}

function extractAttribute(xml: string, tag: string, attr: string): string | null {
  const regex = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']*)["']`, "i");
  const match = xml.match(regex);
  return match ? match[1] : null;
}

function feedCompany(block: string): string | null {
  return (
    extractText(block, "company") ??
    extractText(block, "dc:creator") ??
    extractText(block, "himalayasJobs:companyName")
  );
}

function feedLocation(block: string): string | null {
  const direct =
    extractText(block, "location") ??
    extractText(block, "himalayasJobs:locationRestriction");
  if (direct) return direct;
  // We Work Remotely: região/país/estado em tags próprias do feed.
  const parts = [
    extractText(block, "region"),
    extractText(block, "state"),
    extractText(block, "country"),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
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
      company: feedCompany(block),
      location: feedLocation(block),
      employmentType: extractText(block, "type"),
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
      company: feedCompany(block),
      location: feedLocation(block),
      employmentType: extractText(block, "type"),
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

const EMPLOYMENT_TYPES = new Set(["full_time", "part_time", "contract", "internship", "temporary", "other"]);

function normalizeEmploymentType(raw?: string | null): Job["employment_type"] {
  if (!raw) return null;
  const normalized = raw.toLowerCase().trim().replace(/[\s-]+/g, "_");
  return EMPLOYMENT_TYPES.has(normalized) ? (normalized as Job["employment_type"]) : null;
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

interface RemoteOkItem {
  id?: number | string;
  date?: string;
  company?: string;
  position?: string;
  description?: string;
  url?: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
}

function parseRemoteOk(json: string): FeedItem[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const items: FeedItem[] = [];
  for (const entry of data as RemoteOkItem[]) {
    if (!entry || typeof entry !== "object") continue;
    if (!entry.position || !entry.url) continue;
    items.push({
      title: entry.position,
      url: entry.url.startsWith("http") ? entry.url : `https://remoteok.com/remote-jobs/${entry.id}`,
      description: entry.description ?? null,
      publishedAt: entry.date ?? null,
      externalId: entry.id !== undefined ? String(entry.id) : entry.url,
      company: entry.company ?? null,
      location: entry.location ?? null,
      salaryMin: entry.salary_min ?? null,
      salaryMax: entry.salary_max ?? null,
    });
  }
  return items;
}

export class FreeDiscoveryProvider {
  private sources: string[];
  private delayBetweenRequests: number;
  private jinaApiKey: string | null;

  constructor(sources: string[], options?: { delayBetweenRequests?: number; jinaApiKey?: string | null }) {
    this.sources = sources;
    this.delayBetweenRequests = options?.delayBetweenRequests ?? RATE_LIMIT_MS;
    this.jinaApiKey = options?.jinaApiKey ?? process.env.JINA_API_KEY ?? null;
  }

  async search(_params: JobSearchParams): Promise<Job[]> {
    void _params;
    const allJobs: Job[] = [];
    const seenUrls = new Set<string>();

    for (const sourceUrl of this.sources) {
      try {
        await sleep(this.delayBetweenRequests);
        const jobs = await this.fetchSource(sourceUrl);
        // Cap por fonte: sem ele, a primeira fonte com 100 itens (ex.:
        // We Work Remotely) preenche todas as vagas e as demais fontes
        // nunca contribuem — foi o que aconteceu em produção (60/60 WWR,
        // company/location sempre nulos).
        for (const job of jobs.slice(0, MAX_RESULTS_PER_FEED)) {
          if (seenUrls.has(job.source_url)) continue;
          seenUrls.add(job.source_url);
          allJobs.push(job);
        }
      } catch (error) {
        console.error(`Falha ao descobrir vagas em ${sourceUrl}:`, error instanceof Error ? error.message : String(error));
      }
    }

    return allJobs.slice(0, MAX_RESULTS_PER_SOURCE);
  }

  private async fetchSource(sourceUrl: string): Promise<Job[]> {
    let xml: string;
    try {
      xml = await this.fetchDirect(sourceUrl);
    } catch (directError) {
      // Fallback: Jina Reader contorna bloqueios de IP de datacenter (ex.: HTTP 429).
      // X-Return-Format: html retorna o conteúdo bruto (XML/JSON) sem conversão.
      if (!this.jinaApiKey) throw directError;
      xml = await this.fetchViaJina(sourceUrl);
    }

    const trimmed = xml.trimStart();
    if (trimmed.startsWith("[")) {
      return parseRemoteOk(xml).map((item) => this.itemToJob(item, sourceUrl));
    }

    const type = detectFeedType(xml);
    const items: FeedItem[] = type === "rss" ? parseRss(xml) : type === "atom" ? parseAtom(xml) : [];

    return items.map((item) => this.itemToJob(item, sourceUrl));
  }

  private async fetchDirect(sourceUrl: string): Promise<string> {
    const response = await fetch(sourceUrl, {
      method: "GET",
      headers: {
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*",
        "User-Agent": "JobAgentAI/1.0 (discovery; contact: admin@jobagent.ai)",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return response.text();
  }

  private async fetchViaJina(sourceUrl: string): Promise<string> {
    const response = await fetch(`https://r.jina.ai/${sourceUrl}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.jinaApiKey}`,
        "X-Return-Format": "html",
        Accept: "*/*",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT * 2),
    });

    if (!response.ok) {
      throw new Error(`Jina fallback HTTP ${response.status}`);
    }

    return response.text();
  }

  private itemToJob(item: FeedItem, sourceUrl: string): Job {
    // Fallback de empresa a partir do título quando o feed não traz tag de
    // empresa (ex.: We Work Remotely usa o formato "Empresa: Cargo").
    let company = item.company;
    if (!company) {
      const prefix = item.title.match(/^([^:]{2,60}):\s+\S/);
      if (prefix && prefix[1].trim().split(/\s+/).length <= 5) {
        company = prefix[1].trim();
      }
    }

    return {
      id: crypto.randomUUID(),
      source_id: null,
      external_id: hashExternalId(item.externalId ?? item.url),
      source_url: item.url,
      title: item.title.slice(0, 500),
      company: company ? company.slice(0, 255) : null,
      description: item.description ?? null,
      location: item.location ? item.location.slice(0, 255) : null,
      // Todas as fontes gratuitas atuais são boards de vagas remotas.
      work_mode: "remote",
      employment_type: normalizeEmploymentType(item.employmentType),
      salary_text: null,
      salary_min: item.salaryMin ?? null,
      salary_max: item.salaryMax ?? null,
      salary_currency: item.salaryCurrency ?? null,
      structured_data: {
        source: "free-discovery",
        source_url: sourceUrl,
      },
      published_at: normalizeDate(item.publishedAt),
      expires_at: null,
      status: "active",
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      match_score: null,
      match_reasons: [],
    };
  }
}

export function createFreeDiscoveryProvider(sources?: string[]): FreeDiscoveryProvider {
  const defaultSources = sources ?? [
    "https://weworkremotely.com/remote-jobs.rss",
    "https://remotive.com/remote-jobs/feed",
    "https://himalayas.app/jobs/rss",
    "https://remoteok.com/api",
  ];
  return new FreeDiscoveryProvider(defaultSources);
}

type JobDiscoveryProvider = {
  search(params: JobSearchParams): Promise<Job[]>;
};

export function createDiscoveryProvider(): JobDiscoveryProvider {
  const hub = createHubSearchProvider();
  if (hub) {
    const fallback = createFreeDiscoveryProvider();
    return { async search(params) {
      const results = await hub.search(params).catch(() => []);
      return results.length ? results : fallback.search(params);
    } };
  }
  const brave = createBraveSearchProvider();
  if (brave) {
    return brave;
  }
  return createFreeDiscoveryProvider();
}
