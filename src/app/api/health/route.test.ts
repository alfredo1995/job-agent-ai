import { describe, expect, it } from "vitest";
import { z } from "zod";

const healthSchema = z.object({
  status: z.literal("ok"),
  integrations: z.object({
    supabase: z.enum(["configured", "pending"]),
    inngest: z.enum(["configured", "pending"]),
  }),
});

describe("health response contract", () => {
  it("valida o formato do endpoint de saúde", () => {
    const result = healthSchema.safeParse({
      status: "ok",
      integrations: {
        supabase: "pending",
        inngest: "pending",
      },
    });

    expect(result.success).toBe(true);
  });
});
