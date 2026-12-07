import { Inngest } from "inngest";

export const inngest = new Inngest({
  id: "job-agent-ai",
  isDev: process.env.NODE_ENV === "development",
});
