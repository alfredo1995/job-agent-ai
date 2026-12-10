import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { discoverJobs, getJobSources, updateJobSourceStats } from "@/modules/job-discovery/service";
import type { JobSearchParams } from "@/modules/job-discovery/schemas";

export const discoverJobsScheduled = inngest.createFunction(
  {
    id: "job-discovery-scheduled",
    triggers: [{ cron: "0 * * * *" }],
  },
  async ({ step }) => {
    return step.run("discover-jobs", async () => {
      const supabase = createAdminClient();

      // Brave Search é opcional: sem a key, createDiscoveryProvider
      // faz fallback automático para feeds RSS/Atom gratuitos.
      const maxResultsPerSource = 50;

      const sources = await getJobSources(supabase);
      const activeSources = sources.filter((s) => s.status === "active");

      let totalDiscovered = 0;
      let totalErrors = 0;

      if (activeSources.length === 0) {
        // Nenhuma fonte cadastrada (estado atual em produção): o loop por
        // fontes não executaria descoberta alguma. Fazer uma passada
        // única pelo provedor gratuito (que ignora query/source) para o
        // cron continuar populando vagas mesmo sem job_sources — o loop
        // do agente autônomo já prova esse caminho.
        try {
          const jobs = await discoverJobs(supabase, "scheduled-discovery", {
            limit: maxResultsPerSource,
            page: 1,
            sort_by: "date",
            sort_order: "desc",
          });
          totalDiscovered = jobs.length;
        } catch {
          totalErrors += 1;
        }
        return {
          sources_processed: 0,
          jobs_discovered: totalDiscovered,
          errors: totalErrors,
        };
      }

      for (const source of activeSources) {
        try {
          const jobs = await discoverJobs(supabase, source.id, {
            query: source.category ?? undefined,
            limit: maxResultsPerSource,
            page: 1,
            sort_by: "date",
            sort_order: "desc",
          });

          await updateJobSourceStats(supabase, source.id, jobs.length);
          totalDiscovered += jobs.length;
        } catch (error) {
          await updateJobSourceStats(supabase, source.id, 0, error instanceof Error ? error : new Error(String(error)));
          totalErrors += 1;
        }
      }

      return {
        sources_processed: activeSources.length,
        jobs_discovered: totalDiscovered,
        errors: totalErrors,
      };
    });
  },
);

export const discoverJobsForUser = inngest.createFunction(
  {
    id: "job-discovery-for-user",
    triggers: [{ event: "jobs/discover.requested" }],
    idempotency: "event.data.requestId",
  },
  async ({ event, step }) => {
    return step.run("discover-jobs-for-user", async () => {
      const payload = event.data as {
        userId: string;
        params: Record<string, unknown>;
        requestId: string;
      };

      const supabase = createAdminClient();

      const jobs = await discoverJobs(supabase, payload.userId, payload.params as JobSearchParams);

      return { jobs_discovered: jobs.length, jobs };
    });
  },
);

export const matchJobsToResume = inngest.createFunction(
  {
    id: "job-match-to-resume",
    triggers: [{ event: "jobs/match.requested" }],
    idempotency: "event.data.requestId",
  },
  async ({ event, step }) => {
    const payload = event.data as {
      userId: string;
      resumeId: string;
      limit: number;
      requestId: string;
    };

    // Steps apenas no nível raiz: step.run aninhado dentro de step.run
    // trava no Cloudflare Workers (ver autonomous-agent-functions.ts).
    const matches = await step.run("find-matches", async () => {
      const supabase = createAdminClient();
      const { matchJobsToProfile } = await import("@/modules/job-discovery/service");
      return matchJobsToProfile(supabase, payload.userId, payload.resumeId, payload.limit);
    });

    await step.run("save-matches", async () => matches);

    return { matches_found: matches.length, matches };
  },
);