import { AIProvider, PROVIDER_CONFIGS } from "@/types";
import { OpenRouterProvider } from "@/providers/openrouter";
import { OpenAIProvider } from "@/providers/openai";
import { GeminiProvider } from "@/providers/gemini";
import { AnthropicProvider } from "@/providers/anthropic";
import { OllamaProvider } from "@/providers/ollama";
import { LMStudioProvider } from "@/providers/lmstudio";
import { OpenAICompatibleProvider } from "@/providers/openai-compatible";

export function createProvider(
  providerId: AIProvider,
  apiKey: string,
  model: string,
  baseUrl: string,
  temperature: number,
  maxTokens: number,
): ModelProvider {
  const config = PROVIDER_CONFIGS[providerId];

  switch (providerId) {
    case "openrouter":
      return new OpenRouterProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "openai":
      return new OpenAIProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "gemini":
      return new GeminiProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "anthropic":
      return new AnthropicProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "ollama":
      return new OllamaProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "lmstudio":
      return new LMStudioProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    case "openai-compatible":
      return new OpenAICompatibleProvider({
        baseUrl: baseUrl || config.defaultBaseUrl,
        apiKey,
        model: model || config.defaultModel,
        temperature,
        maxTokens,
      });
    default:
      throw new Error(`Provedor desconhecido: ${providerId}`);
  }
}

import { ModelProvider } from "@/providers/model-provider";