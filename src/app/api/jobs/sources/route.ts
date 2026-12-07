import { createClient } from "@/lib/supabase/server";
import { jobSourceSchema } from "@/modules/job-discovery/schemas";
import { getJobSources, upsertJobSource } from "@/modules/job-discovery/service";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: "Não autenticado." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const sources = await getJobSources(supabase);

    return new Response(JSON.stringify({ sources }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Get job sources error:", error);
    return new Response(JSON.stringify({ error: "Falha ao buscar fontes." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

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
    const sourceData = jobSourceSchema.omit({ id: true, discovered_at: true, jobs_found: true, error_history: true }).parse(body);

    const source = await upsertJobSource(supabase, sourceData);

    return new Response(JSON.stringify({ source }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Create job source error:", error);
    return new Response(JSON.stringify({ error: "Falha ao criar fonte." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}