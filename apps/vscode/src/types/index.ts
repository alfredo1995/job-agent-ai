export type AIProvider =
  | "openrouter"
  | "openai"
  | "gemini"
  | "anthropic"
  | "ollama"
  | "lmstudio"
  | "openai-compatible";

export interface AIModelConfig {
  provider: AIProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  temperature: number;
  maxTokens: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionRequest {
  messages: ChatMessage[];
  model: string;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
}

export interface ChatCompletionResponse {
  id: string;
  model: string;
  choices: Array<{
    index: number;
    message: ChatMessage;
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface ProviderConfig {
  id: AIProvider;
  name: string;
  defaultBaseUrl: string;
  defaultModel: string;
  requiresApiKey: boolean;
  supportsStreaming: boolean;
}

export const PROVIDER_CONFIGS: Record<AIProvider, ProviderConfig> = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-oss-120b",
    requiresApiKey: true,
    supportsStreaming: true,
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o",
    requiresApiKey: true,
    supportsStreaming: true,
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.0-flash-exp",
    requiresApiKey: true,
    supportsStreaming: true,
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-3-5-sonnet-20241022",
    requiresApiKey: true,
    supportsStreaming: true,
  },
  ollama: {
    id: "ollama",
    name: "Ollama",
    defaultBaseUrl: "http://localhost:11434",
    defaultModel: "llama3.2",
    requiresApiKey: false,
    supportsStreaming: true,
  },
  lmstudio: {
    id: "lmstudio",
    name: "LM Studio",
    defaultBaseUrl: "http://localhost:1234/v1",
    defaultModel: "local-model",
    requiresApiKey: false,
    supportsStreaming: true,
  },
  "openai-compatible": {
    id: "openai-compatible",
    name: "OpenAI Compatible",
    defaultBaseUrl: "",
    defaultModel: "local-model",
    requiresApiKey: false,
    supportsStreaming: true,
  },
};