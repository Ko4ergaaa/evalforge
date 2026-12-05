import { estimateCostUsd, estimateTokens } from "../pricing.js";
import type { ProviderConfig, ProviderResponse } from "../types.js";
import {
  HttpStatusError,
  withRetry,
  type CompletionOptions,
  type LLMProvider,
} from "./base.js";

interface AnthropicMessageResponse {
  model?: string;
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

/**
 * Provider for Anthropic Messages API (`/v1/messages`).
 */
export class AnthropicProvider implements LLMProvider {
  readonly name = "anthropic";

  constructor(private readonly config: ProviderConfig) {}

  async complete(prompt: string, options?: CompletionOptions): Promise<ProviderResponse> {
    const apiKeyEnv = this.config.apiKeyEnv ?? "ANTHROPIC_API_KEY";
    const apiKey = process.env[apiKeyEnv];
    if (!apiKey) {
      throw new Error(
        `Missing API key: environment variable "${apiKeyEnv}" is not set.`
      );
    }

    const baseUrl = (this.config.baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
    const systemPrompt = options?.systemPrompt ?? this.config.systemPrompt;

    const body: Record<string, unknown> = {
      model: this.config.model,
      max_tokens: options?.maxTokens ?? this.config.maxTokens ?? 1024,
      temperature: options?.temperature ?? this.config.temperature ?? 0,
      messages: [{ role: "user", content: prompt }],
    };

    if (systemPrompt) {
      body["system"] = systemPrompt;
    }

    const timeoutMs = this.config.timeoutMs ?? 30_000;
    const maxRetries = this.config.maxRetries ?? 2;
    const started = performance.now();

    const data = await withRetry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new HttpStatusError(
            res.status,
            `Anthropic API error (${res.status}): ${text.slice(0, 300)}`
          );
        }

        return (await res.json()) as AnthropicMessageResponse;
      } finally {
        clearTimeout(timer);
      }
    }, maxRetries);

    const latencyMs = performance.now() - started;
    const output = (data.content ?? [])
      .filter((block) => block.type === "text" && typeof block.text === "string")
      .map((block) => block.text)
      .join("");

    const model = data.model ?? this.config.model;
    const promptTokens = data.usage?.input_tokens ?? estimateTokens(prompt);
    const completionTokens = data.usage?.output_tokens ?? estimateTokens(output);
    const costUsd = estimateCostUsd(model, promptTokens, completionTokens);

    return {
      output,
      latencyMs,
      promptTokens,
      completionTokens,
      costUsd,
      model,
    };
  }
}
