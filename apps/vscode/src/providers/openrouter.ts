import { OpenAICompatibleProvider } from "@/providers/openai-compatible";

export class OpenRouterProvider extends OpenAICompatibleProvider {
  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    super({
      baseUrl: config.baseUrl || "https://openrouter.ai/api/v1",
      apiKey: config.apiKey,
      model: config.model || "openai/gpt-oss-120b",
      temperature: config.temperature,
      maxTokens: config.maxTokens,
    });
  }

  getHeaders(): Record<string, string> {
    const headers = super.getHeaders();
    headers["HTTP-Referer"] = "https://github.com/alfredo1995/ai-coding-agent";
    headers["X-Title"] = "AI Coding Agent";
    return headers;
  }
}