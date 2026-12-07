import type { SupabaseClient } from "@supabase/supabase-js";
import { extractResumeText } from "@/modules/document-extraction";
import { extractResumeWithGroq } from "@/modules/llm-provider-manager/groq";
import { resumeProfileSchema, type ResumeProfile } from "@/modules/resume-intelligence/schemas";

export async function hashText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function persistResumeProfile(
  supabase: SupabaseClient,
  resumeId: string,
  userId: string,
  profile: ResumeProfile,
  manualEdits = false,
) {
  const parsed = resumeProfileSchema.parse(profile);

  const assertSuccess = (error: { message: string } | null, operation: string) => {
    if (error) {
      throw new Error(`Falha ao persistir ${operation}: ${error.message}`);
    }
  };

  const experienceDelete = await supabase
    .from("resume_experiences")
    .delete()
    .eq("resume_id", resumeId);
  assertSuccess(experienceDelete.error, "experiências");
  assertSuccess((await supabase.from("resume_skills").delete().eq("resume_id", resumeId)).error, "competências");
  assertSuccess((await supabase.from("resume_education").delete().eq("resume_id", resumeId)).error, "formações");
  assertSuccess((await supabase.from("resume_learning").delete().eq("resume_id", resumeId)).error, "cursos");
  assertSuccess((await supabase.from("resume_languages").delete().eq("resume_id", resumeId)).error, "idiomas");

  const experiences = parsed.experiences.map((item) => ({
    resume_id: resumeId,
    user_id: userId,
    company: item.company,
    title: item.title,
    start_date: item.start_date,
    end_date: item.end_date,
    is_current: item.current,
    description: item.description,
    inferred: item.inferred,
  }));
  if (experiences.length) {
    assertSuccess((await supabase.from("resume_experiences").insert(experiences)).error, "experiências");
  }

  const skills = [
    ...parsed.technical_skills.map((item) => ({ ...item, category: "technical" as const })),
    ...parsed.behavioral_skills.map((item) => ({ ...item, category: "behavioral" as const })),
    ...parsed.specific_knowledge.map((item) => ({ ...item, category: "specific" as const })),
  ].map((item) => ({
    resume_id: resumeId,
    user_id: userId,
    name: item.name,
    category: item.category,
    level: item.level,
    inferred: item.inferred,
  }));
  if (skills.length) {
    assertSuccess((await supabase.from("resume_skills").insert(skills)).error, "competências");
  }

  const education = parsed.education.map((item) => ({
    resume_id: resumeId,
    user_id: userId,
    ...item,
  }));
  if (education.length) {
    assertSuccess((await supabase.from("resume_education").insert(education)).error, "formações");
  }

  const learning = [
    ...parsed.courses,
    ...parsed.certifications,
  ].map((item) => ({
    resume_id: resumeId,
    user_id: userId,
    name: item.name,
    issuer: item.issuer,
    issued_date: item.issued_date,
    type: item.type,
    inferred: item.inferred,
  }));
  if (learning.length) {
    assertSuccess((await supabase.from("resume_learning").insert(learning)).error, "cursos e certificações");
  }

  const languages = parsed.languages.map((item) => ({
    resume_id: resumeId,
    user_id: userId,
    ...item,
  }));
  if (languages.length) {
    assertSuccess((await supabase.from("resume_languages").insert(languages)).error, "idiomas");
  }

  const profileUpsert = await supabase
    .from("resume_profiles")
    .upsert({
      resume_id: resumeId,
      user_id: userId,
      structured_profile: parsed,
      manual_edits: manualEdits,
    }, { onConflict: "resume_id" });
  assertSuccess(profileUpsert.error, "perfil estruturado");
}

export async function processResume(
  supabase: SupabaseClient,
  resumeId: string,
  userId: string,
) {
  const { data: resume, error } = await supabase
    .from("resumes")
    .select("*")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .single();

  if (error || !resume) {
    throw new Error("Currículo não encontrado.");
  }

  await supabase
    .from("resumes")
    .update({
      analysis_status: "extracting",
      analysis_error: null,
    })
    .eq("id", resumeId)
    .eq("user_id", userId);

  const { data: file, error: downloadError } = await supabase.storage
    .from("resumes")
    .download(resume.storage_path);

  if (downloadError || !file) {
    throw new Error(`Não foi possível baixar o currículo: ${downloadError?.message ?? "arquivo ausente"}`);
  }

  let text: string;
  try {
    const resumeFile = new File([await file.arrayBuffer()], resume.original_name, {
      type: resume.mime_type,
    });
    text = await extractResumeText(resumeFile);
  } catch (extractionError) {
    const message = extractionError instanceof Error
      ? extractionError.message
      : "Falha na extração do documento.";
    await supabase
      .from("resumes")
      .update({ analysis_status: "extraction_failed", analysis_error: message })
      .eq("id", resumeId)
      .eq("user_id", userId);
    await supabase.from("resume_processing_logs").insert({
      resume_id: resumeId,
      user_id: userId,
      status: "extraction_failed",
      error: message,
    });
    throw new Error(message);
  }

  if (text.length < 20) {
    const message = "O documento não contém texto suficiente para análise.";
    await supabase
      .from("resumes")
      .update({
        extracted_text: text,
        analysis_status: "empty_document",
        analysis_error: message,
      })
      .eq("id", resumeId)
      .eq("user_id", userId);
    await supabase.from("resume_processing_logs").insert({
      resume_id: resumeId,
      user_id: userId,
      status: "empty_document",
      error: message,
    });
    throw new Error(message);
  }

  await supabase
    .from("resumes")
    .update({
      extracted_text: text,
      analysis_status: "interpreting",
    })
    .eq("id", resumeId)
    .eq("user_id", userId);

  if (!process.env.GROQ_API_KEY) {
    const message = "GROQ_API_KEY não configurada. Configure a credencial para interpretar o currículo.";
    await supabase
      .from("resumes")
      .update({
        analysis_status: "needs_configuration",
        analysis_error: message,
      })
      .eq("id", resumeId)
      .eq("user_id", userId);
    await supabase.from("resume_processing_logs").insert({
      resume_id: resumeId,
      user_id: userId,
      status: "needs_configuration",
      provider: "groq",
      error: message,
      metadata: { extracted_characters: text.length },
    });
    return { status: "needs_configuration", message, extractedText: text };
  }

  try {
    const result = await extractResumeWithGroq(text);
    const textHash = await hashText(text);

    await persistResumeProfile(supabase, resumeId, userId, result.profile, false);
    await supabase
      .from("resume_profiles")
      .update({
        source_model: result.model,
        source_provider: "groq",
        extraction_text_hash: textHash,
      })
      .eq("resume_id", resumeId)
      .eq("user_id", userId);
    await supabase
      .from("resumes")
      .update({
        analysis_status: "completed",
        analysis_error: null,
        processed_at: new Date().toISOString(),
        reprocessing_count: (resume.reprocessing_count ?? 0) + 1,
      })
      .eq("id", resumeId)
      .eq("user_id", userId);
    await supabase.from("resume_processing_logs").insert({
      resume_id: resumeId,
      user_id: userId,
      status: "completed",
      provider: "groq",
      model: result.model,
      metadata: {
        extracted_characters: text.length,
        text_hash: textHash,
        usage: result.usage,
      },
    });

    return { status: "completed", profile: result.profile };
  } catch (llmError) {
    const message = llmError instanceof Error
      ? llmError.message
      : "Falha na interpretação pela Groq.";
    await supabase
      .from("resumes")
      .update({
        analysis_status: "llm_failed",
        analysis_error: message,
      })
      .eq("id", resumeId)
      .eq("user_id", userId);
    await supabase.from("resume_processing_logs").insert({
      resume_id: resumeId,
      user_id: userId,
      status: "llm_failed",
      provider: "groq",
      error: message,
    });
    throw new Error(message);
  }
}
