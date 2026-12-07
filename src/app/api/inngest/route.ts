import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import {
  foundationHeartbeat,
  processResumeRequested,
  recoverInterruptedResumes,
  discoverJobsScheduled,
  discoverJobsForUser,
  matchJobsToResume,
} from "@/inngest/functions";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    foundationHeartbeat,
    processResumeRequested,
    recoverInterruptedResumes,
    discoverJobsScheduled,
    discoverJobsForUser,
    matchJobsToResume,
  ],
});
