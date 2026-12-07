import { NextResponse } from "next/server";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { resumeProfileEditSchema } from "@/modules/resume-intelligence/schemas";
import { persistResumeProfile } from "@/modules/resume-manager/processing";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("resumes")
    .select("*, resume_profiles(*)")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Currículo não encontrado." }, { status: 404 });
  }

  return NextResponse.json({ resume: data });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { data: ownedResume } = await supabase
    .from("resumes")
    .select("id")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!ownedResume) {
    return NextResponse.json({ error: "Currículo não encontrado." }, { status: 404 });
  }

  const body = await request.json();
  const parsed = resumeProfileEditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: "Dados do perfil inválidos.",
      issues: parsed.error.flatten(),
    }, { status: 400 });
  }

  const { data: existingProfile } = await supabase
    .from("resume_profiles")
    .select("structured_profile")
    .eq("resume_id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  const base = existingProfile?.structured_profile ?? {
    name: null,
    professional_summary: null,
    experiences: [],
    technical_skills: [],
    behavioral_skills: [],
    education: [],
    courses: [],
    certifications: [],
    languages: [],
    specific_knowledge: [],
    areas_of_expertise: [],
    compatible_roles: [],
  };

  const merged = {
    ...base,
    ...parsed.data,
  };

  await persistResumeProfile(supabase, id, auth.user.id, merged, true);
  await supabase
    .from("resumes")
    .update({ analysis_status: "completed", analysis_error: null })
    .eq("id", id)
    .eq("user_id", auth.user.id);

  return NextResponse.json({ profile: merged });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase não configurado." }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { data: resume } = await supabase
    .from("resumes")
    .select("storage_path")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .single();

  if (!resume) {
    return NextResponse.json({ error: "Currículo não encontrado." }, { status: 404 });
  }

  const { error: storageError } = await supabase.storage
    .from("resumes")
    .remove([resume.storage_path]);
  if (storageError) {
    return NextResponse.json({
      error: "Falha ao excluir o arquivo do currículo.",
    }, { status: 502 });
  }
  const { error } = await supabase
    .from("resumes")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id);

  if (error) {
    return NextResponse.json({ error: "Falha ao excluir o currículo." }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
