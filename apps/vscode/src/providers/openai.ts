import { OpenAICompatibleProvider } from "@/providers/openai-compatible";

export class OpenAIProvider extends OpenAICompatibleProvider {
  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    super({
      baseUrl: config.baseUrl || "https://api.openai.com/v1",
      apiKey: config.apiKey,
      model: config.model || "gpt-4o",
      temperature: config.temperature,
      maxTokens: config.maxTokens,
    });
  }
}