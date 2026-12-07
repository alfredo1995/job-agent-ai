import { OpenAICompatibleProvider } from "@/providers/openai-compatible";
import { ChatCompletionRequest, ChatCompletionResponse } from "@/types";

export class OllamaProvider extends OpenAICompatibleProvider {
  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    super({
      baseUrl: config.baseUrl || "http://localhost:11434",
      apiKey: config.apiKey,
      model: config.model || "llama3.2",
      temperature: config.temperature,
      maxTokens: config.maxTokens,
    });
  }

  getEndpoint(): string {
    return `${this.baseUrl.replace(/\/$/, "")}/api/chat`;
  }

  transformRequest(request: ChatCompletionRequest): unknown {
    return {
      model: this.model,
      messages: request.messages,
      stream: false,
      options: {
        temperature: this.temperature,
        num_predict: this.maxTokens,
      },
    };
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const data = response as {
      model: string;
      created_at: string;
      message: { role: string; content: string };
      done: boolean;
      eval_count?: number;
      eval_duration?: number;
    };

    return {
      id: `ollama-${data.created_at}`,
      model: data.model,
      choices: [
        {
          index: 0,
          message: {
            role: data.message.role as "system" | "user" | "assistant",
            content: data.message.content,
          },
          finish_reason: data.done ? "stop" : "length",
        },
      ],
    };
  }
}