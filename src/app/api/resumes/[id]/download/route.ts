import { NextResponse } from "next/server";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";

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

  const { data: resume } = await supabase
    .from("resumes")
    .select("storage_path, original_name")
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .single();

  if (!resume) {
    return NextResponse.json({ error: "Currículo não encontrado." }, { status: 404 });
  }

  const { data, error } = await supabase.storage
    .from("resumes")
    .createSignedUrl(resume.storage_path, 60);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Não foi possível abrir o documento." }, { status: 500 });
  }

  return NextResponse.redirect(data.signedUrl);
}
