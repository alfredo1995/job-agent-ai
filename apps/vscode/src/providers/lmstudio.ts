import { OpenAICompatibleProvider } from "@/providers/openai-compatible";

export class LMStudioProvider extends OpenAICompatibleProvider {
  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    super({
      baseUrl: config.baseUrl || "http://localhost:1234/v1",
      apiKey: config.apiKey,
      model: config.model || "local-model",
      temperature: config.temperature,
      maxTokens: config.maxTokens,
    });
  }
}