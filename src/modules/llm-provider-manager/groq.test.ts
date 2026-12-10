import { afterEach, describe, expect, it, vi } from "vitest";
import { extractResumeWithGroq, scoreSemanticMatchWithGroq } from "@/modules/llm-provider-manager/groq";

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

describe("scoreSemanticMatchWithGroq", () => {
  it("retorna apenas o campo inteiro validado score da resposta", async () => {
    process.env.GROQ_API_KEY = "test-key";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ score: 42 }) } }],
      }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(scoreSemanticMatchWithGroq("perfil", "vaga")).resolves.toBe(42);

    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.messages[1].content).toContain("<<<VAGA>>>");
    expect(body.messages[0].content).toContain("score");
  });

  it("rejeita resposta sem campo score (nunca extrai número arbitrário)", async () => {
    process.env.GROQ_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ name: "100" }) } }],
      }), { status: 200 }),
    ));

    await expect(scoreSemanticMatchWithGroq("perfil", "vaga")).rejects.toThrow("score inválido");
  });

  it("rejeita score fora do intervalo 0-100", async () => {
    process.env.GROQ_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ score: 150 }) } }],
      }), { status: 200 }),
    ));

    await expect(scoreSemanticMatchWithGroq("perfil", "vaga")).rejects.toThrow("score inválido");
  });
});
