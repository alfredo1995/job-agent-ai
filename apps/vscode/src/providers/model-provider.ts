import { ChatCompletionRequest, ChatCompletionResponse } from "@/types";

export abstract class ModelProvider {
  protected baseUrl: string;
  protected apiKey: string;
  protected model: string;
  protected temperature: number;
  protected maxTokens: number;

  constructor(config: {
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  }) {
    this.baseUrl = config.baseUrl;
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.temperature = config.temperature;
    this.maxTokens = config.maxTokens;
  }

  abstract getHeaders(): Record<string, string>;
  abstract getEndpoint(): string;
  abstract transformRequest(request: ChatCompletionRequest): unknown;
  abstract transformResponse(response: unknown): ChatCompletionResponse;

  async chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const endpoint = this.getEndpoint();
    const body = this.transformRequest(request);
    const headers = this.getHeaders();

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Modelo ${this.model} retornou erro ${response.status}: ${errorText.slice(0, 500)}`,
      );
    }

    const data = await response.json();
    return this.transformResponse(data);
  }

  async chatStream(
    request: ChatCompletionRequest,
    onChunk: (chunk: string) => void,
  ): Promise<void> {
    const endpoint = this.getEndpoint();
    const body = this.transformRequest({ ...request, stream: true });
    const headers = this.getHeaders();

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Modelo ${this.model} retornou erro ${response.status}: ${errorText.slice(0, 500)}`,
      );
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("Sem corpo de resposta disponível para streaming");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const parsed = JSON.parse(data);
          const content = this.extractStreamContent(parsed);
          if (content) onChunk(content);
        } catch {
          // Ignore malformed chunks
        }
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected extractStreamContent(_parsed: unknown): string | null {
    return null;
  }
}