import { createClient } from "@/lib/supabase/server";
import {
  toggleAgent,
  updateAgentConfig,
  type UpdateAgentConfigInput,
} from "@/modules/agent/service";

export async function PATCH(
  _request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Response(JSON.stringify({ error: "Não autenticado." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body: UpdateAgentConfigInput = await _request.json();

    const { config, error } = await updateAgentConfig(supabase, user.id, body);

    if (error) {
      return new Response(JSON.stringify({ error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!config) {
      return new Response(JSON.stringify({ error: "Configuração não encontrada." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ config }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Falha ao atualizar configuração do agente." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
