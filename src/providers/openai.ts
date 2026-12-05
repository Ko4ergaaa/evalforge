import { estimateCostUsd, estimateTokens } from "../pricing.js";
import type { ProviderConfig, ProviderResponse } from "../types.js";
import {
  HttpStatusError,
  withRetry,
  type CompletionOptions,
  type LLMProvider,
} from "./base.js";

interface OpenAIChatCompletionResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

/**
 * Provider for OpenAI and OpenAI-compatible Chat Completions endpoints
 * (e.g., OpenAI, OpenRouter, Together, vLLM, Ollama `/v1`).
 */
export class OpenAIProvider implements LLMProvider {
  readonly name = "openai";

  constructor(private readonly config: ProviderConfig) {}

  async complete(prompt: string, options?: CompletionOptions): Promise<ProviderResponse> {
    const apiKeyEnv = this.config.apiKeyEnv ?? "OPENAI_API_KEY";
    const apiKey = process.env[apiKeyEnv];
    const baseUrl = (this.config.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");

    if (!apiKey && baseUrl.includes("api.openai.com")) {
      throw new Error(
        `Missing API key: environment variable "${apiKeyEnv}" is not set.`
      );
    }

    const systemPrompt = options?.systemPrompt ?? this.config.systemPrompt;
    const messages: Array<{ role: "system" | "user"; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: prompt });

    const isReasoningModel = /^o[134](?:-|$)/i.test(this.config.model);
    const maxTokens = options?.maxTokens ?? this.config.maxTokens;
    const body: Record<string, unknown> = {
      model: this.config.model,
      messages,
    };
    if (!isReasoningModel) {
      body["temperature"] = options?.temperature ?? this.config.temperature ?? 0;
      if (maxTokens !== undefined) {
        body["max_tokens"] = maxTokens;
      }
    } else if (maxTokens !== undefined) {
      body["max_completion_tokens"] = maxTokens;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const timeoutMs = this.config.timeoutMs ?? 30_000;
    const maxRetries = this.config.maxRetries ?? 2;
    const started = performance.now();

    const data = await withRetry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new HttpStatusError(
            res.status,
            `OpenAI API error (${res.status}): ${text.slice(0, 300)}`
          );
        }

        return (await res.json()) as OpenAIChatCompletionResponse;
      } finally {
        clearTimeout(timer);
      }
    }, maxRetries);

    const latencyMs = performance.now() - started;
    const output = data.choices?.[0]?.message?.content ?? "";
    const model = data.model ?? this.config.model;
    const promptTokens = data.usage?.prompt_tokens ?? estimateTokens(prompt);
    const completionTokens = data.usage?.completion_tokens ?? estimateTokens(output);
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
