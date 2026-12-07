import { NextResponse } from "next/server";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { inngest } from "@/inngest/client";

export async function POST(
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
    .select("id")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!resume) {
    return NextResponse.json({ error: "Currículo não encontrado." }, { status: 404 });
  }

  if (!process.env.INNGEST_EVENT_KEY) {
    return NextResponse.json({
      error: "INNGEST_EVENT_KEY não configurada. Configure o Inngest para processamento em segundo plano.",
    }, { status: 503 });
  }

  const requestId = crypto.randomUUID();
  await supabase
    .from("resumes")
    .update({
      analysis_status: "queued",
      analysis_error: null,
    })
    .eq("id", id)
    .eq("user_id", auth.user.id);

  const { error: taskError } = await supabase.from("processing_tasks").insert({
    idempotency_key: requestId,
    task_type: "resume.process",
    status: "queued",
    user_id: auth.user.id,
    resume_id: id,
    payload: { resumeId: id, userId: auth.user.id, requestId },
  });
  if (taskError) {
    await supabase
      .from("resumes")
      .update({
        analysis_status: "queue_failed",
        analysis_error: "Falha ao registrar a tarefa persistente.",
      })
      .eq("id", id)
      .eq("user_id", auth.user.id);
    return NextResponse.json({
      error: "Falha ao persistir a tarefa de processamento.",
    }, { status: 500 });
  }

  try {
    await inngest.send({
      name: "resume/process.requested",
      id: requestId,
      data: { resumeId: id, userId: auth.user.id, requestId },
    });
    await supabase
      .from("processing_tasks")
      .update({ status: "queued", available_at: new Date().toISOString() })
      .eq("idempotency_key", requestId)
      .eq("user_id", auth.user.id);
    return NextResponse.json({ status: "queued", requestId });
  } catch (error) {
    await supabase
      .from("resumes")
      .update({
        analysis_status: "queue_failed",
        analysis_error: "Falha ao enviar a tarefa ao Inngest.",
      })
      .eq("id", id)
      .eq("user_id", auth.user.id);
    await supabase
      .from("processing_tasks")
      .update({
        status: "failed",
        error: "Falha ao enviar a tarefa ao Inngest.",
      })
      .eq("idempotency_key", requestId)
      .eq("user_id", auth.user.id);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Falha ao agendar o processamento.",
    }, { status: 502 });
  }
}
