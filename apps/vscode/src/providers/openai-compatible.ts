import { ModelProvider } from "@/providers/model-provider";
import { ChatCompletionRequest, ChatCompletionResponse } from "@/types";

function validateBaseUrl(baseUrl: string): void {
  if (!baseUrl) return;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(`URL de base inválida: ${baseUrl}`);
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error(`Protocolo não suportado: ${url.protocol}. Use http:// ou https://.`);
  }
  if (url.username || url.password) {
    throw new Error("Credenciais embutidas na URL não são permitidas.");
  }
}

export class OpenAICompatibleProvider extends ModelProvider {
  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    super(config);
    validateBaseUrl(this.baseUrl);
  }
  getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers["Authorization"] = `Bearer ${this.apiKey}`;
    }
    return headers;
  }

  getEndpoint(): string {
    return `${this.baseUrl.replace(/\/$/, "")}/chat/completions`;
  }

  transformRequest(request: ChatCompletionRequest): unknown {
    return {
      model: this.model,
      messages: request.messages,
      temperature: this.temperature,
      max_tokens: this.maxTokens,
      stream: request.stream ?? false,
    };
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const data = response as {
      id: string;
      model: string;
      choices: Array<{
        index: number;
        message: { role: string; content: string };
        finish_reason: string;
      }>;
      usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };
    return {
      id: data.id,
      model: data.model,
      choices: data.choices.map((c) => ({
        index: c.index,
        message: {
          role: c.message.role as "system" | "user" | "assistant",
          content: c.message.content,
        },
        finish_reason: c.finish_reason,
      })),
      usage: data.usage,
    };
  }

  protected extractStreamContent(parsed: unknown): string | null {
    const data = parsed as {
      choices: Array<{ delta?: { content?: string } }>;
    };
    return data.choices?.[0]?.delta?.content ?? null;
  }
}