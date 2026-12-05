import { estimateCostUsd, estimateTokens } from "../pricing.js";
import type { ProviderConfig, ProviderResponse } from "../types.js";
import { sleep, type CompletionOptions, type LLMProvider } from "./base.js";

/**
 * Deterministic local mock provider for offline testing, demos, and CI pipelines.
 * Matches prompts against `config.responses` (substring or regex) and falls back
 * to a smart contextual response when no explicit rule matches.
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock";

  constructor(private readonly config: ProviderConfig) {}

  async complete(prompt: string, _options?: CompletionOptions): Promise<ProviderResponse> {
    const started = performance.now();
    const delayMs = this.config.simulatedLatencyMs ?? 18;
    if (delayMs > 0) {
      // Deterministic tiny jitter (+/- 3ms) based on prompt length so latency percentiles look realistic
      const jitter = (prompt.length % 7) - 3;
      await sleep(Math.max(1, delayMs + jitter));
    }

    const output = this.resolveOutput(prompt);
    const latencyMs = Math.max(1, performance.now() - started);
    const promptTokens = estimateTokens(prompt);
    const completionTokens = estimateTokens(output);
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

  private resolveOutput(prompt: string): string {
    if (prompt.includes("EVALFORGE_JUDGE_RUBRIC")) {
      const isEmpty = prompt.includes("--- CANDIDATE RESPONSE ---\n(empty)");
      return JSON.stringify({
        score: isEmpty ? 0.1 : 0.92,
        passed: !isEmpty,
        reason: isEmpty
          ? "Candidate response was empty."
          : "Response satisfies rubric criteria clearly and accurately.",
      });
    }

    const rules = this.config.responses;
    if (rules) {
      for (const [pattern, response] of Object.entries(rules)) {
        if (prompt.toLowerCase().includes(pattern.toLowerCase())) {
          return response;
        }
        try {
          const regex = new RegExp(pattern, "i");
          if (regex.test(prompt)) {
            return response;
          }
        } catch {
          // Ignore invalid regex keys; treat as literal substring only
        }
      }
    }

    const lower = prompt.toLowerCase();
    if (lower.includes("json")) {
      return JSON.stringify({
        status: "ok",
        category: "general",
        priority: "medium",
        summary: "Mock structured response",
      });
    }

    return `Mock response for prompt (${prompt.length} chars).`;
  }
}
