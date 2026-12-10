import type { SupabaseClient } from "@supabase/supabase-js";

export interface EvidenceInput {
  applicationId: string;
  userId: string;
  platform: string;
  jobUrl: string;
  submissionMethod: string;
  externalApplicationId?: string | null;
  confirmationType: "email" | "web_response" | "api_response" | "manual" | "none";
  confirmationEvidence: Record<string, unknown>;
  result: "submitted" | "confirmation_pending" | "failed" | "manual_action_required";
  failureReason?: string | null;
}

export interface EvidenceRecord {
  id: string;
  application_id: string;
  user_id: string;
  platform: string;
  job_url: string;
  submitted_at: string;
  submission_method: string;
  external_application_id: string | null;
  confirmation_type: string;
  confirmation_evidence: Record<string, unknown>;
  result: string;
  failure_reason: string | null;
  created_at: string;
}

export async function recordEvidence(
  supabase: SupabaseClient,
  input: EvidenceInput,
): Promise<{ evidence: EvidenceRecord | null; error: string | null }> {
  const { data, error } = await supabase
    .from("application_evidence")
    .insert({
      application_id: input.applicationId,
      user_id: input.userId,
      platform: input.platform,
      job_url: input.jobUrl,
      submitted_at: new Date().toISOString(),
      submission_method: input.submissionMethod,
      external_application_id: input.externalApplicationId ?? null,
      confirmation_type: input.confirmationType,
      confirmation_evidence: input.confirmationEvidence,
      result: input.result,
      failure_reason: input.failureReason ?? null,
    })
    .select()
    .single();

  if (error) {
    return { evidence: null, error: error.message };
  }

  return {
    evidence: data as unknown as EvidenceRecord,
    error: null,
  };
}

export async function getEvidenceByApplication(
  supabase: SupabaseClient,
  applicationId: string,
  userId: string,
): Promise<{ evidence: EvidenceRecord[]; error: string | null }> {
  const { data, error } = await supabase
    .from("application_evidence")
    .select("*")
    .eq("application_id", applicationId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    return { evidence: [], error: error.message };
  }

  return { evidence: (data ?? []) as unknown as EvidenceRecord[], error: null };
}

export async function getEvidenceByUser(
  supabase: SupabaseClient,
  userId: string,
  limit = 50,
): Promise<{ evidence: EvidenceRecord[]; error: string | null }> {
  const { data, error } = await supabase
    .from("application_evidence")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return { evidence: [], error: error.message };
  }

  return { evidence: (data ?? []) as unknown as EvidenceRecord[], error: null };
}

export async function countSubmissionsByUserToday(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const { data, error, count } = await supabase
    .from("application_evidence")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("result", "submitted")
    .gte("submitted_at", today.toISOString())
    .lt("submitted_at", tomorrow.toISOString());

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: count ?? 0, error: null };
}

export async function countApplicationAttemptsToday(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  const { error, count } = await supabase
    .from("application_records")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_automatic", true)
    .gte("created_at", start.toISOString())
    .lt("created_at", end.toISOString());

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: count ?? 0, error: null };
}

export async function countEmailsByUserToday(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ count: number; error: string | null }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const { data, error, count } = await supabase
    .from("application_evidence")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("platform", "email")
    .gte("submitted_at", today.toISOString())
    .lt("submitted_at", tomorrow.toISOString());

  if (error) {
    return { count: 0, error: error.message };
  }

  return { count: count ?? 0, error: null };
}
