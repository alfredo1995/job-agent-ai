import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockSecrets = new Map<string, string>();
const mockConfig: Record<string, any> = {
  provider: "openrouter",
  model: "",
  temperature: 0.7,
  maxTokens: 4096,
  baseUrl: "",
  apiKey: "",
};

vi.mock("vscode", () => ({
  workspace: {
    getConfiguration: () => ({
      get: <T>(key: string, defaultValue?: T): T | undefined => {
        if (key in mockConfig) return mockConfig[key] as T;
        return defaultValue;
      },
      update: vi.fn(async (key: string, value: any) => {
        mockConfig[key] = value;
      }),
    }),
  },
  window: {
    showInformationMessage: vi.fn(),
    showErrorMessage: vi.fn(),
    showWarningMessage: vi.fn(),
  },
  commands: {
    registerCommand: vi.fn(),
    executeCommand: vi.fn(),
  },
  ViewColumn: { One: 1 },
}));

import { ConfigStorage } from "@/config/storage";

describe("ConfigStorage", () => {
  let storage: ConfigStorage;

  beforeEach(() => {
    mockSecrets.clear();
    Object.assign(mockConfig, {
      provider: "openrouter",
      model: "",
      temperature: 0.7,
      maxTokens: 4096,
      baseUrl: "",
      apiKey: "",
    });
    storage = new ConfigStorage({
      subscriptions: [],
      secrets: {
        get: vi.fn(async (key: string) => mockSecrets.get(key)),
        store: vi.fn(async (key: string, value: string) => {
          mockSecrets.set(key, value);
        }),
        delete: vi.fn(async (key: string) => {
          mockSecrets.delete(key);
        }),
      } as any,
      workspacePath: "",
      storagePath: "",
      globalStoragePath: "",
      extensionUri: { scheme: "", path: "", fsPath: "", toString: () => "" } as any,
      asAbsolutePath: (p: string) => p,
    } as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("stores and retrieves API key from secrets", async () => {
    await storage.setApiKey("openrouter", "sk-test-123");
    const key = await storage.getApiKey("openrouter");
    expect(key).toBe("sk-test-123");
  });

  it("returns undefined for missing API key", async () => {
    const key = await storage.getApiKey("openai");
    expect(key).toBeUndefined();
  });

  it("deletes API key from secrets", async () => {
    await storage.setApiKey("gemini", "gemini-key");
    await storage.deleteApiKey("gemini");
    const key = await storage.getApiKey("gemini");
    expect(key).toBeUndefined();
  });

  it("resolveApiKey returns stored secret when available", async () => {
    mockSecrets.set("ai-coding-agent-api-key:anthropic", "anthropic-secret");
    const key = await storage.resolveApiKey({
      provider: "anthropic",
      apiKey: "",
      model: "claude-3",
      baseUrl: undefined,
      temperature: 0.7,
      maxTokens: 4096,
    });
    expect(key).toBe("anthropic-secret");
  });

  it("resolveApiKey throws when no key configured", async () => {
    await expect(
      storage.resolveApiKey({
        provider: "openai",
        apiKey: "",
        model: "gpt-4o",
        baseUrl: undefined,
        temperature: 0.7,
        maxTokens: 4096,
      }),
    ).rejects.toThrow("Chave de API não configurada");
  });

  it("getModelConfig returns null when no model set", () => {
    mockConfig.model = "";
    const config = storage.getModelConfig();
    expect(config).toBeNull();
  });

  it("getModelConfig returns config when model is set", () => {
    mockConfig.model = "gpt-4o";
    mockConfig.provider = "openai";
    mockConfig.temperature = 0.5;
    mockConfig.maxTokens = 2000;
    mockConfig.baseUrl = "https://api.openai.com/v1";
    const config = storage.getModelConfig();
    expect(config).not.toBeNull();
    expect(config?.provider).toBe("openai");
    expect(config?.model).toBe("gpt-4o");
    expect(config?.temperature).toBe(0.5);
    expect(config?.maxTokens).toBe(2000);
    expect(config?.baseUrl).toBe("https://api.openai.com/v1");
    expect(config?.apiKey).toBe("");
  });
});
