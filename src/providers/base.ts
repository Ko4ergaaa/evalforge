import type { ProviderConfig, ProviderResponse } from "../types.js";
import { OpenAIProvider } from "./openai.js";
import { AnthropicProvider } from "./anthropic.js";
import { GeminiProvider } from "./gemini.js";
import { MockProvider } from "./mock.js";

/**
 * Per-call options passed to an LLMProvider.
 */
export interface CompletionOptions {
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Common interface implemented by all LLM provider backends.
 */
export interface LLMProvider {
  readonly name: string;
  complete(prompt: string, options?: CompletionOptions): Promise<ProviderResponse>;
}

/**
 * Sleeps for the specified duration in milliseconds.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an async HTTP operation with exponential backoff on 429 / 5xx status codes.
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 300
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      const retryable = err instanceof HttpStatusError && (err.status === 429 || err.status >= 500);
      if (!retryable || attempt >= maxRetries) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      attempt += 1;
      await sleep(delay);
    }
  }
}

/**
 * Error carrying an HTTP status code for retry classification.
 */
export class HttpStatusError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "HttpStatusError";
  }
}

/**
 * Factory creating an LLMProvider from a suite's ProviderConfig.
 */
export function createProvider(config: ProviderConfig): LLMProvider {
  switch (config.type) {
    case "openai":
      return new OpenAIProvider(config);
    case "anthropic":
      return new AnthropicProvider(config);
    case "gemini":
      return new GeminiProvider(config);
    case "mock":
      return new MockProvider(config);
    default: {
      const exhaustive: never = config.type;
      throw new Error(`Unsupported provider type: ${String(exhaustive)}`);
    }
  }
}
