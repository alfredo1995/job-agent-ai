import { ModelProvider } from "@/providers/model-provider";
import { ChatCompletionRequest, ChatCompletionResponse } from "@/types";

export class AnthropicProvider extends ModelProvider {
  getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-api-key": this.apiKey,
      "anthropic-version": "2023-06-01",
    };
  }

  getEndpoint(): string {
    return `${this.baseUrl.replace(/\/$/, "")}/messages`;
  }

  transformRequest(request: ChatCompletionRequest): unknown {
    const systemMessages = request.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");

    const messages = request.messages.filter((m) => m.role !== "system");

    return {
      model: this.model,
      system: systemMessages || undefined,
      messages: messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      })),
      temperature: this.temperature,
      max_tokens: this.maxTokens,
      stream: false,
    };
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const data = response as {
      id: string;
      model: string;
      content: Array<{ type: string; text: string }>;
      stop_reason: string;
      usage?: { input_tokens: number; output_tokens: number };
    };

    const text = data.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("");

    return {
      id: data.id,
      model: data.model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: text,
          },
          finish_reason: data.stop_reason ?? "stop",
        },
      ],
      usage: data.usage
        ? {
            prompt_tokens: data.usage.input_tokens,
            completion_tokens: data.usage.output_tokens,
            total_tokens: data.usage.input_tokens + data.usage.output_tokens,
          }
        : undefined,
    };
  }
}