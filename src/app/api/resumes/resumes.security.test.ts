import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("resume route authentication contract", () => {
  it("todas as consultas de recursos filtram o user_id da sessão", async () => {
    const files = [
      "src/app/api/resumes/route.ts",
      "src/app/api/resumes/[id]/route.ts",
      "src/app/api/resumes/[id]/process/route.ts",
      "src/app/api/resumes/[id]/download/route.ts",
    ];

    for (const file of files) {
      const source = await readFile(file, "utf8");
      expect(source).toContain("auth.user.id");
    }

    const itemRoute = await readFile("src/app/api/resumes/[id]/route.ts", "utf8");
    expect(itemRoute).toContain('.eq("user_id", auth.user.id)');
  });

  it("rejeita explicitamente recursos sem configuração do Supabase", async () => {
    const routeFiles = [
      "src/app/api/resumes/route.ts",
      "src/app/api/resumes/[id]/route.ts",
      "src/app/api/resumes/[id]/process/route.ts",
      "src/app/api/resumes/[id]/download/route.ts",
    ];

    for (const file of routeFiles) {
      const source = await readFile(file, "utf8");
      expect(source).toContain("isSupabaseConfigured");
      expect(source).toContain("{ status: 503 }");
    }
  });
});
