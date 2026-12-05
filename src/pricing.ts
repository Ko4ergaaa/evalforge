/**
 * Per-1M-token pricing rates in USD.
 */
export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

/**
 * Reference USD pricing per 1M input/output tokens for widely used models.
 * Unknown models fall back to a conservative default rate.
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  "gpt-4o": { inputPer1M: 2.5, outputPer1M: 10.0 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "gpt-4.1": { inputPer1M: 2.0, outputPer1M: 8.0 },
  "gpt-4.1-mini": { inputPer1M: 0.4, outputPer1M: 1.6 },
  "o3-mini": { inputPer1M: 1.1, outputPer1M: 4.4 },
  "claude-3-5-sonnet-latest": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "claude-3-5-haiku-latest": { inputPer1M: 0.8, outputPer1M: 4.0 },
  "claude-3-7-sonnet-latest": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "gemini-2.5-flash": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "llama-3.3-70b": { inputPer1M: 0.59, outputPer1M: 0.79 },
  "mock-fast": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "mock-smart": { inputPer1M: 2.5, outputPer1M: 10.0 },
};

const DEFAULT_PRICING: ModelPricing = { inputPer1M: 1.0, outputPer1M: 3.0 };

const SORTED_PRICING_ENTRIES = Object.entries(MODEL_PRICING).sort(
  ([a], [b]) => b.length - a.length
);

/**
 * Looks up pricing for a model name using exact or longest-prefix match.
 */
export function getModelPricing(model: string): ModelPricing {
  const normalized = model.trim().toLowerCase().replace(/^models\//, "");
  const exact = MODEL_PRICING[normalized];
  if (exact) {
    return exact;
  }

  for (const [key, pricing] of SORTED_PRICING_ENTRIES) {
    if (normalized.startsWith(key)) {
      return pricing;
    }
  }

  return DEFAULT_PRICING;
}

/**
 * Estimates USD cost from prompt and completion token counts.
 */
export function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const pricing = getModelPricing(model);
  const inputCost = (Math.max(0, promptTokens) / 1_000_000) * pricing.inputPer1M;
  const outputCost = (Math.max(0, completionTokens) / 1_000_000) * pricing.outputPer1M;
  return Number((inputCost + outputCost).toFixed(8));
}

/**
 * Heuristic token estimator (~4 characters per token) used when providers do not report usage.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
