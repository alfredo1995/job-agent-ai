import { createClient } from "@/lib/supabase/server";
import { toggleAgent } from "@/modules/agent/service";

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
    const { active } = body;

    if (typeof active !== "boolean") {
      return new Response(JSON.stringify({ error: "O campo 'active' é obrigatório e deve ser booleano." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { config, error } = await toggleAgent(supabase, user.id, active);

    if (error) {
      return new Response(JSON.stringify({ error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ config, message: active ? "Agente ativado." : "Agente pausado." }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Falha ao alterar estado do agente." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
