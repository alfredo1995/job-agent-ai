import { createClient } from "@/lib/supabase/server";
import { matchJobsToProfile } from "@/modules/job-discovery/service";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: "Não autenticado." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = await request.json();
    const { resumeId, limit = 20 } = body;

    if (!resumeId) {
      return new Response(JSON.stringify({ error: "resumeId é obrigatório." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const matches = await matchJobsToProfile(supabase, user.id, resumeId, limit);

    return new Response(JSON.stringify({ matches }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Job match error:", error);
    return new Response(JSON.stringify({ error: "Falha ao buscar vagas compatíveis." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}