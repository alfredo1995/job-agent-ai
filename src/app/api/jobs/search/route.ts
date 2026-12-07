import { createClient } from "@/lib/supabase/server";
import { jobSearchParamsSchema } from "@/modules/job-discovery/schemas";
import { searchJobs } from "@/modules/job-discovery/service";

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
    const params = Object.fromEntries(url.searchParams);

    const searchParams = jobSearchParamsSchema.parse({
      query: params.query,
      location: params.location,
      work_mode: params.work_mode,
      employment_type: params.employment_type,
      salary_min: params.salary_min ? parseInt(params.salary_min, 10) : undefined,
      salary_max: params.salary_max ? parseInt(params.salary_max, 10) : undefined,
      salary_currency: params.salary_currency,
      company: params.company,
      source_ids: params.source_ids ? params.source_ids.split(",") : undefined,
      exclude_keywords: params.exclude_keywords ? params.exclude_keywords.split(",") : undefined,
      page: params.page ? parseInt(params.page, 10) : 1,
      limit: params.limit ? parseInt(params.limit, 10) : 20,
      sort_by: params.sort_by,
      sort_order: params.sort_order,
    });

    const result = await searchJobs(supabase, user.id, searchParams);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Job search error:", error);
    return new Response(JSON.stringify({ error: "Falha ao buscar vagas." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}