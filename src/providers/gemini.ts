import { estimateCostUsd, estimateTokens } from "../pricing.js";
import type { ProviderConfig, ProviderResponse } from "../types.js";
import {
  HttpStatusError,
  withRetry,
  type CompletionOptions,
  type LLMProvider,
} from "./base.js";

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

/**
 * Provider for Google Gemini `generateContent` REST API.
 */
export class GeminiProvider implements LLMProvider {
  readonly name = "gemini";

  constructor(private readonly config: ProviderConfig) {}

  async complete(prompt: string, options?: CompletionOptions): Promise<ProviderResponse> {
    const apiKeyEnv = this.config.apiKeyEnv ?? "GEMINI_API_KEY";
    const apiKey = process.env[apiKeyEnv];
    if (!apiKey) {
      throw new Error(
        `Missing API key: environment variable "${apiKeyEnv}" is not set.`
      );
    }

    const baseUrl = (
      this.config.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/+$/, "");
    const modelPath = this.config.model.startsWith("models/")
      ? this.config.model
      : `models/${this.config.model}`;
    const url = `${baseUrl}/${modelPath}:generateContent`;

    const systemPrompt = options?.systemPrompt ?? this.config.systemPrompt;
    const generationConfig: Record<string, unknown> = {
      temperature: options?.temperature ?? this.config.temperature ?? 0,
    };
    const maxTokens = options?.maxTokens ?? this.config.maxTokens;
    if (maxTokens !== undefined) {
      generationConfig["maxOutputTokens"] = maxTokens;
    }

    const body: Record<string, unknown> = {
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig,
    };

    if (systemPrompt) {
      body["systemInstruction"] = {
        parts: [{ text: systemPrompt }],
      };
    }

    const timeoutMs = this.config.timeoutMs ?? 30_000;
    const maxRetries = this.config.maxRetries ?? 2;
    const started = performance.now();

    const data = await withRetry(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new HttpStatusError(
            res.status,
            `Gemini API error (${res.status}): ${text.slice(0, 300)}`
          );
        }

        return (await res.json()) as GeminiGenerateContentResponse;
      } finally {
        clearTimeout(timer);
      }
    }, maxRetries);

    const latencyMs = performance.now() - started;

    if (data.promptFeedback?.blockReason) {
      throw new Error(
        `Gemini prompt blocked: ${data.promptFeedback.blockReason}`
      );
    }

    const firstCandidate = data.candidates?.[0];
    if (!firstCandidate) {
      throw new Error("Gemini API returned no candidates.");
    }

    const parts = firstCandidate.content?.parts ?? [];
    const output = parts.map((p) => p.text ?? "").join("");

    if (!output && firstCandidate.finishReason && firstCandidate.finishReason !== "STOP") {
      throw new Error(
        `Gemini candidate stopped without output (finishReason: ${firstCandidate.finishReason}).`
      );
    }

    const promptTokens = data.usageMetadata?.promptTokenCount ?? estimateTokens(prompt);
    const completionTokens =
      data.usageMetadata?.candidatesTokenCount ?? estimateTokens(output);
    const costUsd = estimateCostUsd(this.config.model, promptTokens, completionTokens);

    return {
      output,
      latencyMs,
      promptTokens,
      completionTokens,
      costUsd,
      model: this.config.model,
    };
  }
}
