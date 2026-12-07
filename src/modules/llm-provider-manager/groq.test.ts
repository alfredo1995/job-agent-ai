import { afterEach, describe, expect, it, vi } from "vitest";
import { extractResumeWithGroq } from "@/modules/llm-provider-manager/groq";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GROQ_API_KEY;
});

describe("Groq provider", () => {
  it("informa claramente quando a credencial não está configurada", async () => {
    delete process.env.GROQ_API_KEY;
    await expect(extractResumeWithGroq("texto")).rejects.toThrow("GROQ_API_KEY");
  });

  it("rejeita uma resposta da Groq que não atende ao schema", async () => {
    process.env.GROQ_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({ name: "Maria", experiences: [] }),
          },
        }],
      }), { status: 200 }),
    ));

    await expect(extractResumeWithGroq("texto suficiente")).rejects.toThrow();
  });
});
