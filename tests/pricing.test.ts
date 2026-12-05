import { describe, expect, it } from "vitest";
import { estimateCostUsd, estimateTokens, getModelPricing } from "../src/pricing.js";

describe("pricing", () => {
  it("matches longest model prefix before shorter prefixes", () => {
    const mini = getModelPricing("gpt-4o-mini-2024-07-18");
    const full = getModelPricing("gpt-4o-2024-08-06");
    expect(mini.inputPer1M).toBe(0.15);
    expect(full.inputPer1M).toBe(2.5);

    const mini41 = getModelPricing("gpt-4.1-mini-2025-04-14");
    expect(mini41.inputPer1M).toBe(0.4);
  });

  it("strips models/ prefix for Gemini models", () => {
    const flash = getModelPricing("models/gemini-2.5-flash");
    expect(flash.inputPer1M).toBe(0.15);
    expect(flash.outputPer1M).toBe(0.6);
  });

  it("estimates tokens and USD cost cleanly", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("12345678")).toBe(2);
    expect(estimateCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBeCloseTo(0.75, 6);
  });
});
