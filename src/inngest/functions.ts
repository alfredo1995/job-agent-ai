import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { processResume } from "@/modules/resume-manager/processing";
import {
  discoverJobsScheduled,
  discoverJobsForUser,
  matchJobsToResume,
} from "@/inngest/job-discovery-functions";
import { autonomousAgentLoop } from "@/inngest/autonomous-agent-functions";

export const foundationHeartbeat = inngest.createFunction(
  {
    id: "foundation-heartbeat",
    triggers: [{ cron: "0 12 * * *" }],
  },
  async ({ step }) => {
    await step.run("heartbeat", () => ({
      status: "ready",
      message: "A fundação está configurada.",
    }));
  },
);

export const processResumeRequested = inngest.createFunction(
  {
    id: "resume-process-requested",
    triggers: [{ event: "resume/process.requested" }],
    idempotency: "event.data.requestId",
    retries: 3,
  },
  async ({ event, step }) => {
    return step.run("process-resume", async () => {
      const payload = event.data as {
        resumeId: string;
        userId: string;
        requestId: string;
      };
      const supabase = createAdminClient();
      await supabase
        .from("processing_tasks")
        .update({
          status: "processing",
          locked_at: new Date().toISOString(),
          attempts: 1,
        })
        .eq("idempotency_key", payload.requestId);

      try {
        const result = await processResume(supabase, payload.resumeId, payload.userId);
        await supabase
          .from("processing_tasks")
          .update({
            status: "completed",
            completed_at: new Date().toISOString(),
            locked_at: null,
          })
          .eq("idempotency_key", payload.requestId);
        return result;
      } catch (error) {
        await supabase
          .from("processing_tasks")
          .update({
            status: "failed",
            locked_at: null,
            error: error instanceof Error ? error.message : "Falha no processamento.",
          })
          .eq("idempotency_key", payload.requestId);
        throw error;
      }
    });
  },
);

export const recoverInterruptedResumes = inngest.createFunction(
  {
    id: "resume-recovery",
    triggers: [{ cron: "*/30 * * * *" }],
  },
  async ({ step }) => {
    return step.run("recover-interrupted-resumes", async () => {
      const supabase = createAdminClient();
      const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: resumes, error } = await supabase
        .from("resumes")
        .select("id,user_id")
        .in("analysis_status", ["queued", "extracting", "interpreting"])
        .lt("updated_at", cutoff)
        .limit(20);

      if (error) {
        throw new Error(`Falha ao localizar tarefas interrompidas: ${error.message}`);
      }

      let recovered = 0;
      for (const resume of resumes ?? []) {
        const requestId = crypto.randomUUID();
        await supabase
          .from("processing_tasks")
          .insert({
            idempotency_key: requestId,
            task_type: "resume.process.recovery",
            status: "queued",
            user_id: resume.user_id,
            resume_id: resume.id,
            payload: {
              resumeId: resume.id,
              userId: resume.user_id,
              requestId,
              recovered: true,
            },
          });
        await supabase
          .from("resumes")
          .update({
            analysis_status: "queued",
            analysis_error: null,
          })
          .eq("id", resume.id)
          .eq("user_id", resume.user_id);
        await inngest.send({
          name: "resume/process.requested",
          id: requestId,
          data: {
            resumeId: resume.id,
            userId: resume.user_id,
            requestId,
          },
        });
        recovered += 1;
      }

      return { recovered };
    });
  },
);

export const autonomousAgentFunction = autonomousAgentLoop;

export { discoverJobsScheduled, discoverJobsForUser, matchJobsToResume };
