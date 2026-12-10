import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type Application,
  type ApplicationListQuery,
  type CreateApplicationInput,
  type UpdateApplicationInput,
  createApplicationSchema,
  updateApplicationSchema,
  applicationListQuerySchema,
} from "@/modules/applications/schemas";

export type { Application, ApplicationListQuery, CreateApplicationInput, UpdateApplicationInput };

export async function createApplication(
  supabase: SupabaseClient,
  userId: string,
  input: CreateApplicationInput,
): Promise<{ application: Application | null; error: string | null }> {
  const parsed = createApplicationSchema.safeParse(input);
  if (!parsed.success) {
    return { application: null, error: "Dados inválidos." };
  }

  const { job_id, application_date, ...rest } = parsed.data;

  // Verificar duplicidade quando há job_id
  if (job_id) {
    const { data: existing } = await supabase
      .from("application_records")
      .select("id")
      .eq("user_id", userId)
      .eq("job_id", job_id)
      .maybeSingle();

    if (existing) {
      return { application: null, error: "Já existe uma candidatura para esta vaga." };
    }
  }

  const { data, error } = await supabase
    .from("application_records")
    .insert({
      user_id: userId,
      job_id: job_id ?? null,
      title: rest.title,
      company: rest.company,
      city: rest.city ?? null,
      state: rest.state ?? null,
      country: rest.country ?? null,
      work_mode: rest.work_mode ?? null,
      source_url: rest.source_url ?? null,
      match_score: rest.match_score ?? null,
      application_date: application_date ?? new Date().toISOString(),
      application_method: rest.application_method ?? null,
      status: rest.status ?? "interested",
      notes: rest.notes ?? null,
    })
    .select()
    .single();

  if (error) {
    return { application: null, error: error.message };
  }

  return { application: data as unknown as Application, error: null };
}

export async function getApplications(
  supabase: SupabaseClient,
  userId: string,
  query: ApplicationListQuery,
): Promise<{ applications: Application[]; count: number; error: string | null }> {
  const parsed = applicationListQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { applications: [], count: 0, error: "Parâmetros inválidos." };
  }

  const { page, limit, search, status, work_mode, sort_by, sort_order } = parsed.data;
  const offset = (page - 1) * limit;

  let qb = supabase
    .from("application_records")
    .select("*", { count: "exact" })
    .eq("user_id", userId);

  if (search) {
    qb = qb.or(`title.ilike.%${search}%,company.ilike.%${search}%`);
  }

  if (status?.length) {
    qb = qb.in("status", status);
  }

  if (work_mode?.length) {
    qb = qb.in("work_mode", work_mode);
  }

  qb = qb.order(sort_by, { ascending: sort_order === "asc" })
    .range(offset, offset + limit - 1);

  const { data, error, count } = await qb;

  if (error) {
    return { applications: [], count: 0, error: error.message };
  }

  return {
    applications: (data ?? []) as unknown as Application[],
    count: count ?? 0,
    error: null,
  };
}

export async function getApplicationById(
  supabase: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ application: Application | null; error: string | null }> {
  const { data, error } = await supabase
    .from("application_records")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return { application: null, error: error.message };
  }

  return { application: data as unknown as Application, error: null };
}

export async function updateApplication(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  input: UpdateApplicationInput,
): Promise<{ application: Application | null; error: string | null }> {
  const parsed = updateApplicationSchema.safeParse(input);
  if (!parsed.success) {
    return { application: null, error: "Dados inválidos." };
  }

  const { data, error } = await supabase
    .from("application_records")
    .update(parsed.data)
    .eq("id", id)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    return { application: null, error: error.message };
  }

  return { application: data as unknown as Application, error: null };
}

export async function deleteApplication(
  supabase: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ error: string | null; deleted: boolean }> {
  const { data, error } = await supabase
    .from("application_records")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");

  if (error) {
    return { error: error.message, deleted: false };
  }

  return { error: null, deleted: (data ?? []).length > 0 };
}

export async function getApplicationStatusCounts(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ counts: Record<string, number>; error: string | null }> {
  const { data, error } = await supabase
    .from("application_records")
    .select("status")
    .eq("user_id", userId);

  if (error) {
    return { counts: {}, error: error.message };
  }

  const counts: Record<string, number> = {};
  for (const row of data ?? []) {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
  }

  return { counts, error: null };
}
