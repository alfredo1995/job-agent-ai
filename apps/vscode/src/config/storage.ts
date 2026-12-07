import * as vscode from "vscode";

const SECRET_KEY = "ai-coding-agent-api-key";
const CONFIG_KEY = "ai-coding-agent.model-config";

export class ConfigStorage {
  private context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  async getApiKey(provider: string): Promise<string | undefined> {
    const key = `${SECRET_KEY}:${provider}`;
    return this.context.secrets.get(key);
  }

  async setApiKey(provider: string, apiKey: string): Promise<void> {
    const key = `${SECRET_KEY}:${provider}`;
    await this.context.secrets.store(key, apiKey);
  }

  async deleteApiKey(provider: string): Promise<void> {
    const key = `${SECRET_KEY}:${provider}`;
    await this.context.secrets.delete(key);
  }

  getModelConfig(): AIModelConfig | null {
    const raw = vscode.workspace.getConfiguration("ai-coding-agent");
    const provider = (raw.get<AIProvider>("provider", "openrouter") ?? "openrouter") as AIProvider;
    const model = (raw.get<string>("model", "") ?? "") as string;
    const temperature = (raw.get<number>("temperature", 0.7) ?? 0.7) as number;
    const maxTokens = (raw.get<number>("maxTokens", 4096) ?? 4096) as number;
    const baseUrl = (raw.get<string>("baseUrl", "") ?? "") as string;

    if (!model) return null;

    return {
      provider,
      apiKey: "",
      model,
      baseUrl: baseUrl || undefined,
      temperature,
      maxTokens,
    };
  }

  async resolveApiKey(config: AIModelConfig): Promise<string> {
    if (config.apiKey) return config.apiKey;

    const stored = await this.getApiKey(config.provider);
    if (stored) return stored;

    const rawKey = vscode.workspace
      .getConfiguration("ai-coding-agent")
      .get<string>("apiKey", "");
    if (rawKey) return rawKey;

    throw new Error(
      `Chave de API não configurada para o provedor ${config.provider}. Use "AI Coding Agent: Abrir Configurações" para definir.`,
    );
  }
}

interface AIModelConfig {
  provider: AIProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  temperature: number;
  maxTokens: number;
}

type AIProvider =
  | "openrouter"
  | "openai"
  | "gemini"
  | "anthropic"
  | "ollama"
  | "lmstudio"
  | "openai-compatible";