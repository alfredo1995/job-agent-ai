import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { discoverJobs, getJobSources, updateJobSourceStats } from "@/modules/job-discovery/service";
import { jobDiscoveryConfigSchema, type JobSearchParams } from "@/modules/job-discovery/schemas";

export const discoverJobsScheduled = inngest.createFunction(
  {
    id: "job-discovery-scheduled",
    triggers: [{ cron: "0 * * * *" }],
  },
  async ({ step }) => {
    return step.run("discover-jobs", async () => {
      const supabase = createAdminClient();

      const config = jobDiscoveryConfigSchema.parse({
        brave_search_api_key: process.env.BRAVE_SEARCH_API_KEY,
        default_search_params: {},
        max_results_per_source: 50,
        discovery_interval_minutes: 60,
        enable_ai_extraction: true,
        min_reliability_threshold: 30,
      });

      const sources = await getJobSources(supabase);
      const activeSources = sources.filter((s) => s.status === "active");

      let totalDiscovered = 0;
      let totalErrors = 0;

      for (const source of activeSources) {
        try {
          const jobs = await discoverJobs(supabase, source.id, {
            query: source.category ?? undefined,
            limit: config.max_results_per_source,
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
    return step.run("match-jobs-to-resume", async () => {
      const payload = event.data as {
        userId: string;
        resumeId: string;
        limit: number;
        requestId: string;
      };

      const supabase = createAdminClient();

      const matches = await step.run("find-matches", async () => {
        const { matchJobsToProfile } = await import("@/modules/job-discovery/service");
        return matchJobsToProfile(supabase, payload.userId, payload.resumeId, payload.limit);
      });

      await step.run("save-matches", async () => {
        // Store matches in a user-specific table or return them
        return matches;
      });

      return { matches_found: matches.length, matches };
    });
  },
);