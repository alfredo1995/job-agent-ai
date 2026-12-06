import { inngest } from "@/inngest/client";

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
