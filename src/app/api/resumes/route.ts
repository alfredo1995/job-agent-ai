import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { validateResumeFile, MAX_RESUME_SIZE_BYTES } from "@/modules/document-extraction";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      error: "Supabase não configurado.",
    }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("resumes")
    .select("*, resume_profiles(*)")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Falha ao listar currículos." }, { status: 500 });
  }

  return NextResponse.json({ resumes: data });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      error: "Supabase não configurado.",
    }, { status: 503 });
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 });
  }

  let type: "pdf" | "docx";
  try {
    type = validateResumeFile(file);
  } catch (validationError) {
    return NextResponse.json({
      error: validationError instanceof Error ? validationError.message : "Arquivo inválido.",
    }, { status: 400 });
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return NextResponse.json({ error: "O arquivo excede o limite de 10 MB." }, { status: 413 });
  }

  const extension = type === "pdf" ? "pdf" : "docx";
  const resumeId = crypto.randomUUID();
  const storagePath = `${auth.user.id}/${resumeId}.${extension}`;
  const originalName = z.string().trim().min(1).max(255).safeParse(file.name);
  if (!originalName.success) {
    return NextResponse.json({ error: "Nome do arquivo inválido." }, { status: 400 });
  }

  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: `Falha no upload: ${uploadError.message}` }, { status: 500 });
  }

  const { data: resume, error: insertError } = await supabase
    .from("resumes")
    .insert({
      id: resumeId,
      user_id: auth.user.id,
      storage_path: storagePath,
      original_name: originalName.data,
      mime_type: file.type,
      status: "uploaded",
      analysis_status: "uploaded",
    })
    .select("*")
    .single();

  if (insertError || !resume) {
    await supabase.storage.from("resumes").remove([storagePath]);
    return NextResponse.json({ error: "Falha ao registrar o currículo." }, { status: 500 });
  }

  return NextResponse.json({ resume }, { status: 201 });
}
