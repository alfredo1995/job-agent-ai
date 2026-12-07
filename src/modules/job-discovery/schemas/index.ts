import { z } from "zod";

export const jobSourceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
  url: z.string().url(),
  domain: z.string().min(1).max(255),
  category: z.string().max(100).nullable(),
  source_type: z.enum(["job_board", "company_career", "aggregator", "recruiter", "other"]),
  access_method: z.enum(["api", "html_scraping", "rss", "manual"]),
  extraction_method: z.enum(["structured", "ai_extraction", "hybrid"]),
  status: z.enum(["pending", "active", "paused", "error", "deprecated"]),
  reliability: z.number().min(0).max(100).default(0),
  jobs_found: z.number().int().nonnegative().default(0),
  discovered_at: z.string().datetime(),
  last_checked_at: z.string().datetime().nullable(),
  next_check_at: z.string().datetime().nullable(),
  error_history: z.array(z.object({
    timestamp: z.string().datetime(),
    error: z.string(),
    code: z.string().optional(),
  })).default([]),
});

export const jobSchema = z.object({
  id: z.string().uuid(),
  source_id: z.string().uuid().nullable(),
  external_id: z.string().nullable(),
  source_url: z.string().url(),
  title: z.string().min(1).max(500),
  company: z.string().max(255).nullable(),
  description: z.string().nullable(),
  location: z.string().max(255).nullable(),
  work_mode: z.enum(["remote", "hybrid", "on_site", "unspecified"]).nullable(),
  employment_type: z.enum(["full_time", "part_time", "contract", "internship", "temporary", "other"]).nullable(),
  salary_text: z.string().nullable(),
  salary_min: z.number().nullable(),
  salary_max: z.number().nullable(),
  salary_currency: z.string().min(3).max(3).nullable(),
  structured_data: z.record(z.string(), z.unknown()).default(() => ({})),
  published_at: z.string().datetime().nullable(),
  expires_at: z.string().datetime().nullable(),
  status: z.enum(["active", "expired", "filled", "archived"]).default("active"),
  first_seen_at: z.string().datetime(),
  last_seen_at: z.string().datetime(),
  match_score: z.number().min(0).max(100).nullable(),
  match_reasons: z.array(z.string()).default([]),
});

export const jobSearchParamsSchema = z.object({
  query: z.string().min(1).max(500).optional(),
  location: z.string().max(255).optional(),
  work_mode: z.enum(["remote", "hybrid", "on_site"]).optional(),
  employment_type: z.enum(["full_time", "part_time", "contract", "internship", "temporary"]).optional(),
  salary_min: z.number().int().positive().optional(),
  salary_max: z.number().int().positive().optional(),
  salary_currency: z.string().min(3).max(3).optional(),
  company: z.string().max(255).optional(),
  source_ids: z.array(z.string().uuid()).optional(),
  exclude_keywords: z.array(z.string()).optional(),
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(20),
  sort_by: z.enum(["relevance", "date", "salary", "match_score"]).default("relevance"),
  sort_order: z.enum(["asc", "desc"]).default("desc"),
});

export const jobDiscoveryConfigSchema = z.object({
  brave_search_api_key: z.string().min(1),
  default_search_params: jobSearchParamsSchema.partial().default({}),
  max_results_per_source: z.number().int().positive().max(100).default(50),
  discovery_interval_minutes: z.number().int().positive().default(60),
  enable_ai_extraction: z.boolean().default(true),
  min_reliability_threshold: z.number().min(0).max(100).default(30),
});

export type JobSource = z.infer<typeof jobSourceSchema>;
export type Job = z.infer<typeof jobSchema>;
export type JobSearchParams = z.infer<typeof jobSearchParamsSchema>;
export type JobDiscoveryConfig = z.infer<typeof jobDiscoveryConfigSchema>;