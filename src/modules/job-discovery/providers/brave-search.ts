import { JobSearchParams, Job } from "@/modules/job-discovery/schemas";

import { createHash } from "node:crypto";

const BRAVE_SEARCH_URL = "https://api.search.brave.com/res/v1/web/search";

interface BraveSearchResult {
  title: string;
  url: string;
  description: string;
  age?: string;
  language?: string;
  family_friendly?: boolean;
  meta_url?: { scheme: string; netloc: string; path: string; favicon: string };
  extra_snippets?: string[];
  thumbnail?: { src: string; width: number; height: number };
}

interface BraveSearchResponse {
  query: { original: string; altered?: string };
  type: string;
  mixed: { main: Array<{ type: string; index: number }> };
  web: { results: BraveSearchResult[] };
}

export class BraveSearchProvider {
  private apiKey: string;
  private baseUrl: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.baseUrl = BRAVE_SEARCH_URL;
  }

  async search(params: JobSearchParams): Promise<Job[]> {
    const query = this.buildSearchQuery(params);
    const response = await this.fetchResults(query, params.limit ?? 20);
    return this.normalizeResults(response.web.results, params);
  }

  private buildSearchQuery(params: JobSearchParams): string {
    const parts: string[] = [];

    if (params.query) {
      parts.push(params.query);
    }

    if (params.location) {
      parts.push(`location:${params.location}`);
    }

    if (params.work_mode) {
      const modeMap = {
        remote: "remote OR \"work from home\" OR \"work from anywhere\"",
        hybrid: "hybrid",
        on_site: "on-site OR onsite OR office",
      };
      parts.push(modeMap[params.work_mode]);
    }

    if (params.employment_type) {
      const typeMap = {
        full_time: "full-time OR \"full time\"",
        part_time: "part-time OR \"part time\"",
        contract: "contract OR contractor",
        internship: "internship OR intern",
        temporary: "temporary OR temp",
      };
      parts.push(typeMap[params.employment_type]);
    }

    if (params.salary_min) {
      parts.push(`salary:>${params.salary_min}`);
    }

    if (params.company) {
      parts.push(`company:"${params.company}"`);
    }

    if (params.exclude_keywords?.length) {
      parts.push(params.exclude_keywords.map((k) => `-${k}`).join(" "));
    }

    parts.push("(job OR position OR vacancy OR career OR hiring)");

    return parts.join(" ");
  }

  private async fetchResults(query: string, count: number): Promise<BraveSearchResponse> {
    const url = new URL(this.baseUrl);
    url.searchParams.set("q", query);
    url.searchParams.set("count", count.toString());
    url.searchParams.set("safesearch", "moderate");
    url.searchParams.set("text_decorations", "false");

    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": this.apiKey,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Brave Search API error: ${response.status} ${errorText}`);
    }

    return response.json() as Promise<BraveSearchResponse>;
  }

  private normalizeResults(results: BraveSearchResult[], params: JobSearchParams): Job[] {
    return results.map((result, index) => {
      const salary = this.extractSalary(result.description);
      const location = this.extractLocation(result.description, params.location);
      const workMode = this.extractWorkMode(result.description, params.work_mode);
      const employmentType = this.extractEmploymentType(result.description, params.employment_type);
      const company = this.extractCompany(result.title, result.description);

      return {
        id: crypto.randomUUID(),
        source_id: null,
        external_id: this.generateExternalId(result.url),
        source_url: result.url,
        title: result.title,
        company,
        description: result.description,
        location,
        work_mode: workMode,
        employment_type: employmentType,
        salary_text: salary.text,
        salary_min: salary.min,
        salary_max: salary.max,
        salary_currency: salary.currency,
        structured_data: {
          brave_result: {
            age: result.age,
            language: result.language,
            extra_snippets: result.extra_snippets,
            meta_url: result.meta_url,
          },
        },
        published_at: this.parseDate(result.age),
        expires_at: null,
        status: "active",
        first_seen_at: new Date().toISOString(),
        last_seen_at: new Date().toISOString(),
        match_score: null,
        match_reasons: [],
      };
    });
  }

  private extractSalary(text: string): { text: string | null; min: number | null; max: number | null; currency: string | null } {
    const salaryPatterns = [
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*[-–]\s*\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/,
      /\$(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*(?:per year|annually|\/year)/i,
      /(\d{1,3}(?:,\d{3})*)\s*[-–]\s*(\d{1,3}(?:,\d{3})*)\s*(?:USD|EUR|GBP|BRL)/i,
      /(?:USD|EUR|GBP|BRL)\s*(\d{1,3}(?:,\d{3})*)\s*[-–]\s*(\d{1,3}(?:,\d{3})*)/i,
    ];

    for (const pattern of salaryPatterns) {
      const match = text.match(pattern);
      if (match) {
        const min = parseFloat(match[1].replace(/,/g, ""));
        const max = parseFloat(match[2].replace(/,/g, ""));
        const currency = match[0].match(/(USD|EUR|GBP|BRL|\$)/i)?.[1]?.toUpperCase() ?? "USD";
        return { text: match[0], min, max, currency };
      }
    }

    return { text: null, min: null, max: null, currency: null };
  }

  private extractLocation(text: string, preferredLocation?: string): string | null {
    if (preferredLocation) return preferredLocation;

    const locationPatterns = [
      /(?:location|based in|office in):\s*([^,.\n]+)/i,
      /(?:remote|hybrid|on-site)\s*(?:in|at|from)\s+([^,.\n]+)/i,
    ];

    for (const pattern of locationPatterns) {
      const match = text.match(pattern);
      if (match) return match[1].trim();
    }

    return null;
  }

  private extractWorkMode(text: string, preferredMode?: "remote" | "hybrid" | "on_site"): "remote" | "hybrid" | "on_site" | null {
    if (preferredMode) return preferredMode;

    const textLower = text.toLowerCase();
    if (textLower.includes("remote") || textLower.includes("work from home") || textLower.includes("work from anywhere")) {
      return "remote";
    }
    if (textLower.includes("hybrid")) {
      return "hybrid";
    }
    if (textLower.includes("on-site") || textLower.includes("onsite") || textLower.includes("office")) {
      return "on_site";
    }
    return null;
  }

  private extractEmploymentType(text: string, preferredType?: "full_time" | "part_time" | "contract" | "internship" | "temporary"): "full_time" | "part_time" | "contract" | "internship" | "temporary" | null {
    if (preferredType) return preferredType;

    const textLower = text.toLowerCase();
    if (textLower.includes("full-time") || textLower.includes("full time")) return "full_time";
    if (textLower.includes("part-time") || textLower.includes("part time")) return "part_time";
    if (textLower.includes("contract")) return "contract";
    if (textLower.includes("intern")) return "internship";
    if (textLower.includes("temporary") || textLower.includes("temp")) return "temporary";
    return null;
  }

  private extractCompany(title: string, description: string): string | null {
    const companyPatterns = [
      /at\s+([A-Z][a-zA-Z0-9\s&.-]+)(?:\s+is|\s+hiring|\s+seeking|$)/i,
      /([A-Z][a-zA-Z0-9\s&.-]+)\s+is\s+hiring/i,
      /join\s+([A-Z][a-zA-Z0-9\s&.-]+)/i,
    ];

    for (const pattern of companyPatterns) {
      const match = description.match(pattern);
      if (match) return match[1].trim();
    }

    const titleParts = title.split(/\s+at\s+|\s+\|\s+|\s+-\s+/i);
    if (titleParts.length > 1) {
      return titleParts[titleParts.length - 1].trim();
    }

    return null;
  }

  private generateExternalId(url: string): string {
    return createHash("sha256").update(url).digest("hex").slice(0, 32);
  }

  private parseDate(age?: string): string | null {
    if (!age) return null;

    const now = new Date();
    const match = age.match(/(\d+)\s*(day|week|month|hour|minute)s?/i);
    if (!match) return null;

    const value = parseInt(match[1], 10);
    const unit = match[2].toLowerCase();

    let ms = 0;
    switch (unit) {
      case "minute": ms = value * 60 * 1000; break;
      case "hour": ms = value * 60 * 60 * 1000; break;
      case "day": ms = value * 24 * 60 * 60 * 1000; break;
      case "week": ms = value * 7 * 24 * 60 * 60 * 1000; break;
      case "month": ms = value * 30 * 24 * 60 * 60 * 1000; break;
    }

    return new Date(now.getTime() - ms).toISOString();
  }
}

export function createBraveSearchProvider(): BraveSearchProvider {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    throw new Error("BRAVE_SEARCH_API_KEY não configurada.");
  }
  return new BraveSearchProvider(apiKey);
}