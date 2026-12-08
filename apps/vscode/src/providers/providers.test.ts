import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { OpenAICompatibleProvider } from "@/providers/openai-compatible";
import { OpenRouterProvider } from "@/providers/openrouter";
import { OpenAIProvider } from "@/providers/openai";
import { GeminiProvider } from "@/providers/gemini";
import { AnthropicProvider } from "@/providers/anthropic";
import { OllamaProvider } from "@/providers/ollama";
import { LMStudioProvider } from "@/providers/lmstudio";
import { createProvider } from "@/providers";
import { PROVIDER_CONFIGS } from "@/types";
import { ChatCompletionRequest } from "@/types";

const baseConfig = {
  baseUrl: "https://test.example.com/v1",
  apiKey: "test-key-123",
  model: "test-model",
  temperature: 0.7,
  maxTokens: 1000,
};

function makeProvider(Class: any, config?: any) {
  return new Class(config ?? baseConfig);
}

describe("OpenAICompatibleProvider", () => {
  it("builds correct headers with API key", () => {
    const p = makeProvider(OpenAICompatibleProvider);
    expect(p.getHeaders()).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer test-key-123",
    });
  });

  it("builds correct headers without API key", () => {
    const p = makeProvider(OpenAICompatibleProvider, {
      ...baseConfig,
      apiKey: "",
    });
    expect(p.getHeaders()).toEqual({
      "Content-Type": "application/json",
    });
  });

  it("builds correct endpoint", () => {
    const p = makeProvider(OpenAICompatibleProvider);
    expect(p.getEndpoint()).toBe("https://test.example.com/v1/chat/completions");
  });

  it("transforms request correctly", () => {
    const p = makeProvider(OpenAICompatibleProvider);
    const request = {
      messages: [{ role: "user" as const, content: "Hello" }],
      model: "test-model",
      temperature: 0.7,
      max_tokens: 1000,
      stream: false,
    };
    const body = p.transformRequest(request);
    expect(body).toEqual({
      model: "test-model",
      messages: [{ role: "user", content: "Hello" }],
      temperature: 0.7,
      max_tokens: 1000,
      stream: false,
    });
  });

  it("transforms response correctly", () => {
    const p = makeProvider(OpenAICompatibleProvider);
    const response = p.transformResponse({
      id: "chatcmpl-1",
      model: "test-model",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "Hi there" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
    expect(response.id).toBe("chatcmpl-1");
    expect(response.model).toBe("test-model");
    expect(response.choices[0].message.content).toBe("Hi there");
    expect(response.choices[0].finish_reason).toBe("stop");
    expect(response.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
  });

  it("extracts stream content from delta", () => {
    const p = makeProvider(OpenAICompatibleProvider);
    const parsed = { choices: [{ delta: { content: "Hello" } }] };
    expect(p.extractStreamContent(parsed)).toBe("Hello");
  });
});

describe("OpenRouterProvider", () => {
  it("adds OpenRouter-specific headers", () => {
    const p = makeProvider(OpenRouterProvider);
    const headers = p.getHeaders();
    expect(headers["HTTP-Referer"]).toBe("https://github.com/alfredo1995/ai-coding-agent");
    expect(headers["X-Title"]).toBe("AI Coding Agent");
    expect(headers["Authorization"]).toBe("Bearer test-key-123");
  });

  it("uses default baseUrl when not provided", () => {
    const p = new OpenRouterProvider({
      baseUrl: "",
      apiKey: "key",
      model: "",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toContain("openrouter.ai/api/v1/chat/completions");
  });
});

describe("OpenAIProvider", () => {
  it("uses default baseUrl when not provided", () => {
    const p = new OpenAIProvider({
      baseUrl: "",
      apiKey: "key",
      model: "",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toContain("api.openai.com/v1/chat/completions");
  });
});

describe("GeminiProvider", () => {
  it("builds correct endpoint with API key param", () => {
    const p = makeProvider(GeminiProvider);
    expect(p.getEndpoint()).toContain("?key=test-key-123");
    expect(p.getEndpoint()).toContain("/models/test-model:generateContent");
  });

  it("transforms request with system instruction", () => {
    const p = makeProvider(GeminiProvider);
    const body = p.transformRequest({
      messages: [
        { role: "system" as const, content: "You are helpful" },
        { role: "user" as const, content: "Hello" },
        { role: "assistant" as const, content: "Hi" },
        { role: "user" as const, content: "How are you?" },
      ],
      model: "test-model",
      temperature: 0.7,
      max_tokens: 1000,
    });
    expect(body.systemInstruction).toBe("You are helpful");
    expect(body.contents).toHaveLength(3);
    expect(body.contents[0].role).toBe("user");
    expect(body.contents[0].parts[0].text).toBe("Hello");
    expect(body.contents[1].role).toBe("model");
    expect(body.contents[1].parts[0].text).toBe("Hi");
    expect(body.contents[2].role).toBe("user");
    expect(body.contents[2].parts[0].text).toBe("How are you?");
  });

  it("transforms response correctly", () => {
    const p = makeProvider(GeminiProvider);
    const response = p.transformResponse({
      candidates: [
        {
          content: { parts: [{ text: "Gemini response" }] },
          finishReason: "STOP",
        },
      ],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10, totalTokenCount: 30 },
    });
    expect(response.choices[0].message.content).toBe("Gemini response");
    expect(response.choices[0].finish_reason).toBe("stop");
    expect(response.usage).toEqual({ prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
  });

  it("handles empty response gracefully", () => {
    const p = makeProvider(GeminiProvider);
    const response = p.transformResponse({});
    expect(response.choices[0].message.content).toBe("");
    expect(response.choices[0].finish_reason).toBe("stop");
  });
});

describe("AnthropicProvider", () => {
  it("builds correct headers", () => {
    const p = makeProvider(AnthropicProvider);
    expect(p.getHeaders()).toEqual({
      "Content-Type": "application/json",
      "x-api-key": "test-key-123",
      "anthropic-version": "2023-06-01",
    });
  });

  it("transforms request with system messages separated", () => {
    const p = makeProvider(AnthropicProvider);
    const body = p.transformRequest({
      messages: [
        { role: "system" as const, content: "System instruction" },
        { role: "user" as const, content: "Hello" },
      ],
      model: "test-model",
      temperature: 0.7,
      max_tokens: 1000,
    });
    expect(body.system).toBe("System instruction");
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe("user");
    expect(body.stream).toBe(false);
  });

  it("transforms response correctly", () => {
    const p = makeProvider(AnthropicProvider);
    const response = p.transformResponse({
      id: "msg_1",
      model: "claude-3",
      content: [{ type: "text", text: "Claude says hi" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 10, output_tokens: 5 },
    });
    expect(response.id).toBe("msg_1");
    expect(response.choices[0].message.content).toBe("Claude says hi");
    expect(response.choices[0].finish_reason).toBe("end_turn");
    expect(response.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
  });
});

describe("OllamaProvider", () => {
  it("uses /api/chat endpoint", () => {
    const p = makeProvider(OllamaProvider);
    expect(p.getEndpoint()).toContain("/api/chat");
  });

  it("transforms request with Ollama format", () => {
    const p = makeProvider(OllamaProvider, { ...baseConfig, model: "llama3.2" });
    const body = p.transformRequest({
      messages: [{ role: "user" as const, content: "Hello" }],
      model: "llama3.2",
      temperature: 0.7,
      max_tokens: 1000,
    });
    expect(body.model).toBe("llama3.2");
    expect(body.stream).toBe(false);
    expect(body.options.temperature).toBe(0.7);
    expect(body.options.num_predict).toBe(1000);
  });

  it("transforms response correctly", () => {
    const p = makeProvider(OllamaProvider);
    const response = p.transformResponse({
      model: "llama3.2",
      created_at: "2024-01-01",
      message: { role: "assistant", content: "Ollama response" },
      done: true,
    });
    expect(response.choices[0].message.content).toBe("Ollama response");
    expect(response.choices[0].finish_reason).toBe("stop");
  });
});

describe("LMStudioProvider", () => {
  it("uses default baseUrl when not provided", () => {
    const p = new LMStudioProvider({
      baseUrl: "",
      apiKey: "",
      model: "",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toContain("localhost:1234/v1/chat/completions");
  });
});

describe("createProvider factory", () => {
  it("creates OpenRouterProvider", () => {
    const p = createProvider("openrouter", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(OpenRouterProvider);
  });

  it("creates OpenAIProvider", () => {
    const p = createProvider("openai", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(OpenAIProvider);
  });

  it("creates GeminiProvider", () => {
    const p = createProvider("gemini", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(GeminiProvider);
  });

  it("creates AnthropicProvider", () => {
    const p = createProvider("anthropic", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(AnthropicProvider);
  });

  it("creates OllamaProvider", () => {
    const p = createProvider("ollama", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(OllamaProvider);
  });

  it("creates LMStudioProvider", () => {
    const p = createProvider("lmstudio", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(LMStudioProvider);
  });

  it("creates OpenAICompatibleProvider", () => {
    const p = createProvider("openai-compatible", "key", "model", "https://x.com", 0.7, 1000);
    expect(p).toBeInstanceOf(OpenAICompatibleProvider);
  });

  it("throws on unknown provider", () => {
    expect(() =>
      createProvider("unknown" as any, "key", "model", "https://x.com", 0.7, 1000),
    ).toThrow("Provedor desconhecido: unknown");
  });
});

describe("PROVIDER_CONFIGS", () => {
  it("defines all 7 providers", () => {
    const ids = Object.keys(PROVIDER_CONFIGS);
    expect(ids).toContain("openrouter");
    expect(ids).toContain("openai");
    expect(ids).toContain("gemini");
    expect(ids).toContain("anthropic");
    expect(ids).toContain("ollama");
    expect(ids).toContain("lmstudio");
    expect(ids).toContain("openai-compatible");
    expect(ids.length).toBe(7);
  });

  it("has correct default models", () => {
    expect(PROVIDER_CONFIGS.openrouter.defaultModel).toBe("openai/gpt-oss-120b");
    expect(PROVIDER_CONFIGS.openai.defaultModel).toBe("gpt-4o");
    expect(PROVIDER_CONFIGS.gemini.defaultModel).toBe("gemini-2.0-flash-exp");
    expect(PROVIDER_CONFIGS.anthropic.defaultModel).toBe("claude-3-5-sonnet-20241022");
    expect(PROVIDER_CONFIGS.ollama.defaultModel).toBe("llama3.2");
    expect(PROVIDER_CONFIGS.lmstudio.defaultModel).toBe("local-model");
  });

  it("marks Ollama and LM Studio as not requiring API key", () => {
    expect(PROVIDER_CONFIGS.ollama.requiresApiKey).toBe(false);
    expect(PROVIDER_CONFIGS.lmstudio.requiresApiKey).toBe(false);
    expect(PROVIDER_CONFIGS.openrouter.requiresApiKey).toBe(true);
  });

  it("marks all providers as supporting streaming", () => {
    for (const cfg of Object.values(PROVIDER_CONFIGS)) {
      expect(cfg.supportsStreaming).toBe(true);
    }
  });
});

describe("URL validation", () => {
  it("accepts valid https URL", () => {
    const p = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      apiKey: "key",
      model: "model",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toBe("https://api.example.com/v1/chat/completions");
  });

  it("accepts valid http URL (localhost for local providers)", () => {
    const p = new OpenAICompatibleProvider({
      baseUrl: "http://localhost:1234/v1",
      apiKey: "",
      model: "model",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toBe("http://localhost:1234/v1/chat/completions");
  });

  it("accepts empty baseUrl", () => {
    const p = new OpenAICompatibleProvider({
      baseUrl: "",
      apiKey: "key",
      model: "model",
      temperature: 0.7,
      maxTokens: 1000,
    });
    expect(p.getEndpoint()).toBe("/chat/completions");
  });

  it("rejects invalid URL", () => {
    expect(() =>
      new OpenAICompatibleProvider({
        baseUrl: "not-a-url",
        apiKey: "key",
        model: "model",
        temperature: 0.7,
        maxTokens: 1000,
      }),
    ).toThrow("URL de base inválida");
  });

  it("rejects ftp protocol", () => {
    expect(() =>
      new OpenAICompatibleProvider({
        baseUrl: "ftp://files.example.com",
        apiKey: "key",
        model: "model",
        temperature: 0.7,
        maxTokens: 1000,
      }),
    ).toThrow("Protocolo não suportado");
  });

  it("rejects URL with embedded credentials", () => {
    expect(() =>
      new OpenAICompatibleProvider({
        baseUrl: "https://user:pass@api.example.com",
        apiKey: "key",
        model: "model",
        temperature: 0.7,
        maxTokens: 1000,
      }),
    ).toThrow("Credenciais embutidas");
  });
});

describe("Integration with mocked fetch", () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    (globalThis as any).fetch = mockFetch;
  });

  afterEach(() => {
    delete (globalThis as any).fetch;
  });

  it("OpenAICompatibleProvider makes correct API call", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: "chatcmpl-1",
        model: "test-model",
        choices: [{ index: 0, message: { role: "assistant", content: "Hello!" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
      }),
    } as Response);

    const p = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      model: "test-model",
      temperature: 0.7,
      maxTokens: 1000,
    });

    const response = await p.chat({
      messages: [{ role: "user" as const, content: "Hello" }],
      model: "test-model",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.example.com/v1/chat/completions");
    expect(options.method).toBe("POST");
    expect(options.headers["Authorization"]).toBe("Bearer sk-test");
    expect(response.choices[0].message.content).toBe("Hello!");
  });

  it("GeminiProvider makes correct API call with key in URL", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "Gemini response" }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
      }),
    } as Response);

    const p = new GeminiProvider({
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      apiKey: "gemini-key",
      model: "gemini-pro",
      temperature: 0.7,
      maxTokens: 1000,
    });

    const response = await p.chat({
      messages: [{ role: "user" as const, content: "Hi" }],
      model: "gemini-pro",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain("?key=gemini-key");
    expect(url).toContain("/models/gemini-pro:generateContent");
    expect(response.choices[0].message.content).toBe("Gemini response");
  });

  it("AnthropicProvider uses correct headers and endpoint", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: "msg_1",
        model: "claude-3",
        content: [{ type: "text", text: "Claude response" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 5 },
      }),
    } as Response);

    const p = new AnthropicProvider({
      baseUrl: "https://api.anthropic.com/v1",
      apiKey: "anthropic-key",
      model: "claude-3",
      temperature: 0.7,
      maxTokens: 1000,
    });

    const response = await p.chat({
      messages: [{ role: "user" as const, content: "Hi" }],
      model: "claude-3",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(options.headers["x-api-key"]).toBe("anthropic-key");
    expect(options.headers["anthropic-version"]).toBe("2023-06-01");
    expect(response.choices[0].message.content).toBe("Claude response");
  });

  it("handles API error response", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => "Invalid API key",
    } as Response);

    const p = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.com/v1",
      apiKey: "bad-key",
      model: "test-model",
      temperature: 0.7,
      maxTokens: 1000,
    });

    await expect(
      p.chat({ messages: [{ role: "user" as const, content: "Hi" }], model: "test-model" }),
    ).rejects.toThrow("401");
  });

  it("OllamaProvider uses /api/chat endpoint", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        model: "llama3.2",
        created_at: "2024-01-01",
        message: { role: "assistant", content: "Ollama response" },
        done: true,
      }),
    } as Response);

    const p = new OllamaProvider({
      baseUrl: "http://localhost:11434",
      apiKey: "",
      model: "llama3.2",
      temperature: 0.7,
      maxTokens: 1000,
    });

    const response = await p.chat({
      messages: [{ role: "user" as const, content: "Hi" }],
      model: "llama3.2",
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain("/api/chat");
    expect(response.choices[0].message.content).toBe("Ollama response");
  });
});

