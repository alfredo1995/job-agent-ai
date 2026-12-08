import { createClient } from "@/lib/supabase/server";
import {
  createApplication,
  getApplications,
  type CreateApplicationInput,
  type ApplicationListQuery,
} from "@/modules/applications/service";
import type { ApplicationStatus, ApplicationWorkMode } from "@/modules/applications/schemas";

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

    const url = new URL(request.url);
    const query: ApplicationListQuery = {
      page: url.searchParams.get("page") ? parseInt(url.searchParams.get("page")!, 10) : 1,
      limit: url.searchParams.get("limit") ? parseInt(url.searchParams.get("limit")!, 10) : 20,
      search: url.searchParams.get("search") || undefined,
      status: url.searchParams.get("status")
        ? (url.searchParams.get("status")!.split(",") as ApplicationStatus[])
        : undefined,
      work_mode: url.searchParams.get("work_mode")
        ? (url.searchParams.get("work_mode")!.split(",") as ApplicationWorkMode[])
        : undefined,
      sort_by: (url.searchParams.get("sort_by") as ApplicationListQuery["sort_by"]) || "application_date",
      sort_order: (url.searchParams.get("sort_order") as ApplicationListQuery["sort_order"]) || "desc",
    };

    const { applications, count, error } = await getApplications(supabase, user.id, query);

    if (error) {
      return new Response(JSON.stringify({ error }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ applications, count }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Falha ao listar candidaturas." }), {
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

    const body: CreateApplicationInput = await request.json();

    const { application, error } = await createApplication(supabase, user.id, body);

    if (error) {
      return new Response(JSON.stringify({ error }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ application }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Falha ao criar candidatura." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
