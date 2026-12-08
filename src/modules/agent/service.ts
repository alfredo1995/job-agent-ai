import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type AgentConfig,
  type AgentExecution,
  type CreateAgentConfigInput,
  type CreateEmailLogInput,
  type CreateRecruiterContactInput,
  type EmailLog,
  type RecruiterContact,
  type UpdateAgentConfigInput,
  agentConfigSchema,
  agentExecutionSchema,
  createAgentConfigSchema,
  createEmailLogSchema,
  createRecruiterContactSchema,
  emailLogSchema,
  recruiterContactSchema,
  updateAgentConfigSchema,
} from "@/modules/agent/schemas";

export type {
  AgentConfig,
  AgentExecution,
  CreateAgentConfigInput,
  CreateEmailLogInput,
  CreateRecruiterContactInput,
  EmailLog,
  RecruiterContact,
  UpdateAgentConfigInput,
};

export async function getAgentConfig(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ config: AgentConfig | null; error: string | null }> {
  const { data, error } = await supabase
    .from("agent_configs")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return { config: null, error: error.message };
  }

  if (!data) {
    return { config: null, error: null };
  }

  return { config: agentConfigSchema.parse(data), error: null };
}

export async function createAgentConfig(
  supabase: SupabaseClient,
  userId: string,
  input: CreateAgentConfigInput,
): Promise<{ config: AgentConfig | null; error: string | null }> {
  const parsed = createAgentConfigSchema.safeParse(input);
  if (!parsed.success) {
    return { config: null, error: "Dados de configuração inválidos." };
  }

  const { data, error } = await supabase
    .from("agent_configs")
    .insert({ ...parsed.data, user_id: userId })
    .select()
    .single();

  if (error) {
    return { config: null, error: error.message };
  }

  return { config: agentConfigSchema.parse(data), error: null };
}

export async function updateAgentConfig(
  supabase: SupabaseClient,
  userId: string,
  input: UpdateAgentConfigInput,
): Promise<{ config: AgentConfig | null; error: string | null }> {
  const parsed = updateAgentConfigSchema.safeParse(input);
  if (!parsed.success) {
    return { config: null, error: "Dados de configuração inválidos." };
  }

  const { data, error } = await supabase
    .from("agent_configs")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    return { config: null, error: error.message };
  }

  if (!data) {
    return { config: null, error: "Configuração não encontrada." };
  }

  return { config: agentConfigSchema.parse(data), error: null };
}

export async function toggleAgent(
  supabase: SupabaseClient,
  userId: string,
  active: boolean,
): Promise<{ config: AgentConfig | null; error: string | null }> {
  const { data, error } = await supabase
    .from("agent_configs")
    .update({ agent_active: active, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    return { config: null, error: error.message };
  }

  if (!data) {
    return { config: null, error: "Configuração não encontrada." };
  }

  return { config: agentConfigSchema.parse(data), error: null };
}

export async function recordAgentExecution(
  supabase: SupabaseClient,
  userId: string,
  executionType: AgentExecution["execution_type"],
  status: AgentExecution["status"],
  payload: {
    jobsDiscovered?: number;
    jobsMatched?: number;
    applicationsCreated?: number;
    applicationsSent?: number;
    emailsSent?: number;
    errors?: string[];
    metadata?: Record<string, unknown>;
  },
): Promise<{ execution: AgentExecution | null; error: string | null }> {
  const { data, error } = await supabase
    .from("agent_executions")
    .insert({
      user_id: userId,
      execution_type: executionType,
      status,
      jobs_discovered: payload.jobsDiscovered ?? 0,
      jobs_matched: payload.jobsMatched ?? 0,
      applications_created: payload.applicationsCreated ?? 0,
      applications_sent: payload.applicationsSent ?? 0,
      emails_sent: payload.emailsSent ?? 0,
      errors: payload.errors ?? [],
      metadata: payload.metadata ?? {},
    })
    .select()
    .single();

  if (error) {
    return { execution: null, error: error.message };
  }

  return { execution: agentExecutionSchema.parse(data), error: null };
}

export async function getAgentExecutions(
  supabase: SupabaseClient,
  userId: string,
  limit = 20,
): Promise<{ executions: AgentExecution[]; error: string | null }> {
  const { data, error } = await supabase
    .from("agent_executions")
    .select("*")
    .eq("user_id", userId)
    .order("started_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { executions: [], error: error.message };
  }

  return {
    executions: (data ?? []).map((e) => agentExecutionSchema.parse(e)),
    error: null,
  };
}

export async function createRecruiterContact(
  supabase: SupabaseClient,
  userId: string,
  input: CreateRecruiterContactInput,
): Promise<{ contact: RecruiterContact | null; error: string | null }> {
  const parsed = createRecruiterContactSchema.safeParse(input);
  if (!parsed.success) {
    return { contact: null, error: "Dados do contato inválidos." };
  }

  // Verificar duplicidade por email
  const { data: existing } = await supabase
    .from("recruiter_contacts")
    .select("id")
    .eq("user_id", userId)
    .eq("email", parsed.data.email)
    .maybeSingle();

  if (existing) {
    return { contact: null, error: "Contato já cadastrado." };
  }

  const { data, error } = await supabase
    .from("recruiter_contacts")
    .insert({ ...parsed.data, user_id: userId })
    .select()
    .single();

  if (error) {
    return { contact: null, error: error.message };
  }

  return { contact: recruiterContactSchema.parse(data), error: null };
}

export async function getRecruiterContacts(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ contacts: RecruiterContact[]; error: string | null }> {
  const { data, error } = await supabase
    .from("recruiter_contacts")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    return { contacts: [], error: error.message };
  }

  return {
    contacts: (data ?? []).map((c) => recruiterContactSchema.parse(c)),
    error: null,
  };
}

export async function markRecruiterContacted(
  supabase: SupabaseClient,
  userId: string,
  contactId: string,
): Promise<{ contact: RecruiterContact | null; error: string | null }> {
  const { data, error } = await supabase
    .from("recruiter_contacts")
    .update({
      contacted: true,
      contacted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", contactId)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    return { contact: null, error: error.message };
  }

  if (!data) {
    return { contact: null, error: "Contato não encontrado." };
  }

  return { contact: recruiterContactSchema.parse(data), error: null };
}

export async function createEmailLog(
  supabase: SupabaseClient,
  userId: string,
  input: CreateEmailLogInput,
): Promise<{ log: EmailLog | null; error: string | null }> {
  const parsed = createEmailLogSchema.safeParse(input);
  if (!parsed.success) {
    return { log: null, error: "Dados do e-mail inválidos." };
  }

  const { data, error } = await supabase
    .from("email_logs")
    .insert({ ...parsed.data, user_id: userId })
    .select()
    .single();

  if (error) {
    return { log: null, error: error.message };
  }

  return { log: emailLogSchema.parse(data), error: null };
}

export async function getEmailLogs(
  supabase: SupabaseClient,
  userId: string,
  limit = 50,
): Promise<{ logs: EmailLog[]; error: string | null }> {
  const { data, error } = await supabase
    .from("email_logs")
    .select("*")
    .eq("user_id", userId)
    .order("sent_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { logs: [], error: error.message };
  }

  return {
    logs: (data ?? []).map((l) => emailLogSchema.parse(l)),
    error: null,
  };
}

export async function countApplicationsToday(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const { data, error, count } = await supabase
    .from("application_records")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_automatic", true)
    .gte("created_at", today.toISOString())
    .lt("created_at", tomorrow.toISOString());

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: count ?? 0, error: null };
}

export async function countEmailsToday(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const { data, error, count } = await supabase
    .from("email_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "sent")
    .gte("sent_at", today.toISOString())
    .lt("sent_at", tomorrow.toISOString());

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: count ?? 0, error: null };
}

export async function getLatestResumeProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ resumeId: string | null; profile: Record<string, unknown> | null; error: string | null }> {
  const { data: resume, error } = await supabase
    .from("resumes")
    .select("id")
    .eq("user_id", userId)
    .eq("analysis_status", "completed")
    .order("processed_at", { ascending: false })
    .maybeSingle();

  if (error) {
    return { resumeId: null, profile: null, error: error.message };
  }

  if (!resume) {
    return { resumeId: null, profile: null, error: null };
  }

  const { data: profile, error: profileError } = await supabase
    .from("resume_profiles")
    .select("structured_profile")
    .eq("resume_id", resume.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (profileError) {
    return { resumeId: null, profile: null, error: profileError.message };
  }

  return { resumeId: resume.id, profile: profile?.structured_profile ?? null, error: null };
}

export async function getActiveJobs(
  supabase: SupabaseClient,
  limit = 100,
): Promise<{ jobs: Record<string, unknown>[]; error: string | null }> {
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("status", "active")
    .order("first_seen_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { jobs: [], error: error.message };
  }

  return { jobs: (data ?? []), error: null };
}

export async function createApplicationRecord(
  supabase: SupabaseClient,
  userId: string,
  data: {
    jobId: string | null;
    title: string;
    company: string;
    city: string | null;
    state: string | null;
    country: string | null;
    workMode: string | null;
    sourceUrl: string | null;
    matchScore: number | null;
    applicationDate: string;
    applicationMethod: string;
    status: string;
    notes: string | null;
    isAutomatic: boolean;
    matchScoreAtApplication: number | null;
    applicationEvidence: string | Record<string, unknown> | null;
    failureReason: string | null;
    platform?: string | null;
    externalApplicationId?: string | null;
    confirmationType?: string | null;
    confirmationEvidence?: Record<string, unknown> | null;
    submittedAt?: string | null;
    submissionMethod?: string | null;
  },
): Promise<{ application: Record<string, unknown> | null; error: string | null }> {
  // Verificar duplicidade quando há job_id
  if (data.jobId) {
    const { data: existing } = await supabase
      .from("application_records")
      .select("id")
      .eq("user_id", userId)
      .eq("job_id", data.jobId)
      .maybeSingle();

    if (existing) {
      return { application: null, error: "Já existe uma candidatura para esta vaga." };
    }
  }

  const { data: inserted, error } = await supabase
    .from("application_records")
    .insert({
      user_id: userId,
      job_id: data.jobId,
      title: data.title,
      company: data.company,
      city: data.city,
      state: data.state,
      country: data.country,
      work_mode: data.workMode,
      source_url: data.sourceUrl,
      match_score: data.matchScore,
      application_date: data.applicationDate,
      application_method: data.applicationMethod,
      status: data.status,
      notes: data.notes,
      is_automatic: data.isAutomatic,
      match_score_at_application: data.matchScoreAtApplication,
      application_evidence: data.applicationEvidence,
      failure_reason: data.failureReason,
      platform: data.platform ?? null,
      external_application_id: data.externalApplicationId ?? null,
      confirmation_type: data.confirmationType ?? null,
      confirmation_evidence: data.confirmationEvidence ?? null,
      submitted_at: data.submittedAt ?? null,
      submission_method: data.submissionMethod ?? null,
    })
    .select()
    .single();

  if (error) {
    return { application: null, error: error.message };
  }

  return { application: inserted, error: null };
}
