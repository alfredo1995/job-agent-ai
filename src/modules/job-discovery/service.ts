import type { SupabaseClient } from "@supabase/supabase-js";
import { createDiscoveryProvider } from "@/modules/job-discovery/providers/free-discovery";
import { Job, JobSource, JobSearchParams, jobSchema, jobSourceSchema } from "@/modules/job-discovery/schemas";

export async function discoverJobs(
  supabase: SupabaseClient,
  userId: string,
  params: JobSearchParams,
): Promise<Job[]> {
  const provider = createDiscoveryProvider();
  const jobs = await provider.search(params);

  const savedJobs: Job[] = [];
  for (const job of jobs) {
    const saved = await upsertJob(supabase, job);
    if (saved) savedJobs.push(saved);
  }

  return savedJobs;
}

export async function upsertJob(supabase: SupabaseClient, job: Job): Promise<Job | null> {
  const { data: existing } = await supabase
    .from("jobs")
    .select("id")
    .eq("source_url", job.source_url)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("jobs")
      .update({
        title: job.title,
        company: job.company,
        description: job.description,
        location: job.location,
        work_mode: job.work_mode,
        employment_type: job.employment_type,
        salary_text: job.salary_text,
        salary_min: job.salary_min,
        salary_max: job.salary_max,
        salary_currency: job.salary_currency,
        structured_data: job.structured_data,
        published_at: job.published_at,
        expires_at: job.expires_at,
        status: job.status,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select()
      .single();

    if (error) throw new Error(`Falha ao atualizar vaga: ${error.message}`);
    return jobSchema.parse(data);
  }

  const { data, error } = await supabase
    .from("jobs")
    .insert({
      source_id: job.source_id,
      external_id: job.external_id,
      source_url: job.source_url,
      title: job.title,
      company: job.company,
      description: job.description,
      location: job.location,
      work_mode: job.work_mode,
      employment_type: job.employment_type,
      salary_text: job.salary_text,
      salary_min: job.salary_min,
      salary_max: job.salary_max,
      salary_currency: job.salary_currency,
      structured_data: job.structured_data,
      published_at: job.published_at,
      expires_at: job.expires_at,
      status: job.status,
      first_seen_at: job.first_seen_at,
      last_seen_at: job.last_seen_at,
    })
    .select()
    .single();

  if (error) throw new Error(`Falha ao inserir vaga: ${error.message}`);
  return jobSchema.parse(data);
}

export async function searchJobs(
  supabase: SupabaseClient,
  userId: string,
  params: JobSearchParams,
): Promise<{ jobs: Job[]; total: number }> {
  let query = supabase
    .from("jobs")
    .select("*", { count: "exact" })
    .eq("status", "active");

  if (params.query) {
    query = query.or(`title.ilike.%${params.query}%,description.ilike.%${params.query}%,company.ilike.%${params.query}%`);
  }

  if (params.location) {
    query = query.ilike("location", `%${params.location}%`);
  }

  if (params.work_mode) {
    query = query.eq("work_mode", params.work_mode);
  }

  if (params.employment_type) {
    query = query.eq("employment_type", params.employment_type);
  }

  if (params.salary_min) {
    query = query.gte("salary_min", params.salary_min);
  }

  if (params.salary_max) {
    query = query.lte("salary_max", params.salary_max);
  }

  if (params.company) {
    query = query.ilike("company", `%${params.company}%`);
  }

  if (params.source_ids?.length) {
    query = query.in("source_id", params.source_ids);
  }

  if (params.exclude_keywords?.length) {
    for (const keyword of params.exclude_keywords) {
      query = query.not("title", "ilike", `%${keyword}%`).not("description", "ilike", `%${keyword}%`);
    }
  }

  const sortBy = params.sort_by ?? "relevance";
  const sortOrder = params.sort_order ?? "desc";

  switch (sortBy) {
    case "date":
      query = query.order("published_at", { ascending: sortOrder === "asc" });
      break;
    case "salary":
      query = query.order("salary_max", { ascending: sortOrder === "asc", nullsFirst: false });
      break;
    case "match_score":
      query = query.order("match_score", { ascending: sortOrder === "asc", nullsFirst: false });
      break;
    default:
      query = query.order("first_seen_at", { ascending: sortOrder === "asc" });
  }

  const page = params.page ?? 1;
  const limit = params.limit ?? 20;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  query = query.range(from, to);

  const { data, error, count } = await query;

  if (error) throw new Error(`Falha ao buscar vagas: ${error.message}`);

  return {
    jobs: (data ?? []).map((job) => jobSchema.parse(job)),
    total: count ?? 0,
  };
}

export async function getJobSources(supabase: SupabaseClient): Promise<JobSource[]> {
  const { data, error } = await supabase
    .from("job_sources")
    .select("*")
    .order("discovered_at", { ascending: false });

  if (error) throw new Error(`Falha ao buscar fontes: ${error.message}`);

  return (data ?? []).map((source) => jobSourceSchema.parse(source));
}

export async function upsertJobSource(supabase: SupabaseClient, source: Omit<JobSource, "id" | "discovered_at" | "jobs_found" | "error_history">): Promise<JobSource> {
  const { data: existing } = await supabase
    .from("job_sources")
    .select("id")
    .eq("domain", source.domain)
    .eq("url", source.url)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("job_sources")
      .update({
        name: source.name,
        category: source.category,
        source_type: source.source_type,
        access_method: source.access_method,
        extraction_method: source.extraction_method,
        status: source.status,
        reliability: source.reliability,
        next_check_at: source.next_check_at,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select()
      .single();

    if (error) throw new Error(`Falha ao atualizar fonte: ${error.message}`);
    return jobSourceSchema.parse(data);
  }

  const { data, error } = await supabase
    .from("job_sources")
    .insert({
      ...source,
      discovered_at: new Date().toISOString(),
      jobs_found: 0,
      error_history: [],
    })
    .select()
    .single();

  if (error) throw new Error(`Falha ao inserir fonte: ${error.message}`);
  return jobSourceSchema.parse(data);
}

export async function updateJobSourceStats(
  supabase: SupabaseClient,
  sourceId: string,
  jobsFound: number,
  error?: Error,
): Promise<void> {
  const updates: Record<string, unknown> = {
    jobs_found: jobsFound,
    last_checked_at: new Date().toISOString(),
    next_check_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  };

  if (error) {
    const { data: source } = await supabase
      .from("job_sources")
      .select("error_history")
      .eq("id", sourceId)
      .single();

    const errorHistory = (source?.error_history ?? []) as Array<{ timestamp: string; error: string; code?: string }>;
    errorHistory.push({
      timestamp: new Date().toISOString(),
      error: error.message,
      code: "DISCOVERY_ERROR",
    });

    if (errorHistory.length > 10) {
      errorHistory.splice(0, errorHistory.length - 10);
    }

    updates.error_history = errorHistory;
    updates.status = "error";
  } else {
    updates.status = "active";
  }

  const { error: updateError } = await supabase
    .from("job_sources")
    .update(updates)
    .eq("id", sourceId);

  if (updateError) throw new Error(`Falha ao atualizar estatísticas da fonte: ${updateError.message}`);
}

export async function matchJobsToProfile(
  supabase: SupabaseClient,
  userId: string,
  resumeId: string,
  limit = 20,
): Promise<Job[]> {
  const { data: profile } = await supabase
    .from("resume_profiles")
    .select("structured_profile")
    .eq("resume_id", resumeId)
    .eq("user_id", userId)
    .single();

  if (!profile?.structured_profile) {
    throw new Error("Perfil do currículo não encontrado.");
  }

  const profileData = profile.structured_profile as Record<string, unknown>;
  const keywords: string[] = [];

  if (profileData.technical_skills) {
    keywords.push(...(profileData.technical_skills as Array<{ name: string }>).map((s) => s.name));
  }
  if (profileData.behavioral_skills) {
    keywords.push(...(profileData.behavioral_skills as Array<{ name: string }>).map((s) => s.name));
  }
  if (profileData.areas_of_expertise) {
    keywords.push(...(profileData.areas_of_expertise as string[]));
  }
  if (profileData.compatible_roles) {
    keywords.push(...(profileData.compatible_roles as string[]));
  }

  if (keywords.length === 0) {
    return [];
  }

  const { data: jobs, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("status", "active")
    .or(keywords.map((k) => `title.ilike.%${k}%`).join(","))
    .limit(limit);

  if (error) throw new Error(`Falha ao buscar vagas compatíveis: ${error.message}`);

  return (jobs ?? []).map((job) => {
    const matchedKeywords = keywords.filter((k) =>
      job.title.toLowerCase().includes(k.toLowerCase()) ||
      job.description?.toLowerCase().includes(k.toLowerCase())
    );

    return jobSchema.parse({
      ...job,
      match_score: Math.min(100, matchedKeywords.length * 10),
      match_reasons: matchedKeywords.slice(0, 5),
    });
  }).sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0));
}