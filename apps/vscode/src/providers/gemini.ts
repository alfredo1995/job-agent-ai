import { ModelProvider } from "@/providers/model-provider";
import { ChatCompletionRequest, ChatCompletionResponse } from "@/types";

export class GeminiProvider extends ModelProvider {
  getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
    };
  }

  getEndpoint(): string {
    const keyParam = this.apiKey ? `?key=${this.apiKey}` : "";
    return `${this.baseUrl.replace(/\/$/, "")}/models/${this.model}:generateContent${keyParam}`;
  }

  transformRequest(request: ChatCompletionRequest): unknown {
    const systemInstruction = request.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");

    const contents = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    return {
      systemInstruction: systemInstruction || undefined,
      contents,
      generationConfig: {
        temperature: this.temperature,
        maxOutputTokens: this.maxTokens,
      },
    };
  }

  transformResponse(response: unknown): ChatCompletionResponse {
    const data = response as {
      candidates: Array<{
        content: { parts: Array<{ text: string }> };
        finishReason: string;
      }>;
      usageMetadata?: {
        promptTokenCount: number;
        candidatesTokenCount: number;
        totalTokenCount: number;
      };
    };

    const candidate = data.candidates?.[0];
    const content = candidate?.content?.parts?.[0]?.text ?? "";

    return {
      id: "gemini",
      model: this.model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content,
          },
          finish_reason: candidate?.finishReason?.toLowerCase() ?? "stop",
        },
      ],
      usage: data.usageMetadata
        ? {
            prompt_tokens: data.usageMetadata.promptTokenCount,
            completion_tokens: data.usageMetadata.candidatesTokenCount,
            total_tokens: data.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }
}