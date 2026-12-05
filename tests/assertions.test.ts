import { describe, expect, it } from "vitest";
import { computeTokenSimilarity, evaluateAssertion } from "../src/evaluators/assertions.js";
import type { ProviderResponse } from "../src/types.js";

const baseResponse: ProviderResponse = {
  output: '{"status":"ok","count":3}',
  latencyMs: 42,
  promptTokens: 20,
  completionTokens: 10,
  costUsd: 0.00012,
  model: "mock-fast",
};

describe("evaluateAssertion", () => {
  it("evaluates contains and not-contains", () => {
    const res1 = evaluateAssertion({ type: "contains", value: "STATUS" }, baseResponse);
    expect(res1.passed).toBe(true);

    const res2 = evaluateAssertion(
      { type: "contains", value: "STATUS", caseSensitive: true },
      baseResponse
    );
    expect(res2.passed).toBe(false);

    const res3 = evaluateAssertion({ type: "not-contains", value: "error" }, baseResponse);
    expect(res3.passed).toBe(true);
  });

  it("evaluates exact and regex", () => {
    const exact = evaluateAssertion(
      { type: "exact", value: '{"status":"ok","count":3}' },
      baseResponse
    );
    expect(exact.passed).toBe(true);

    const regex = evaluateAssertion({ type: "regex", value: '"count":\\s*\\d+' }, baseResponse);
    expect(regex.passed).toBe(true);
  });

  it("evaluates json-valid and json-schema (including fenced JSON)", () => {
    const fenced: ProviderResponse = {
      ...baseResponse,
      output: '```json\n{"status":"ok","count":3,"tags":["a"]}\n```',
    };

    expect(evaluateAssertion({ type: "json-valid" }, fenced).passed).toBe(true);
    expect(
      evaluateAssertion(
        {
          type: "json-schema",
          schema: {
            required: ["status", "count"],
            properties: { status: "string", count: "number", tags: "array" },
          },
        },
        fenced
      ).passed
    ).toBe(true);

    const badSchema = evaluateAssertion(
      {
        type: "json-schema",
        schema: {
          required: ["missingKey"],
          properties: { count: "string" },
        },
      },
      fenced
    );
    expect(badSchema.passed).toBe(false);
    expect(badSchema.message).toContain("missing required field");
  });

  it("evaluates latency-ms, cost-usd, and word-count", () => {
    expect(evaluateAssertion({ type: "latency-ms", value: 100 }, baseResponse).passed).toBe(true);
    expect(evaluateAssertion({ type: "latency-ms", value: 10 }, baseResponse).passed).toBe(false);
    expect(evaluateAssertion({ type: "cost-usd", value: 0.001 }, baseResponse).passed).toBe(true);
    expect(evaluateAssertion({ type: "cost-usd", value: 0.00001 }, baseResponse).passed).toBe(false);

    const prose: ProviderResponse = { ...baseResponse, output: "one two three four" };
    expect(evaluateAssertion({ type: "word-count", min: 2, max: 5 }, prose).passed).toBe(true);
    expect(evaluateAssertion({ type: "word-count", min: 6 }, prose).passed).toBe(false);
  });

  it("evaluates token similarity", () => {
    const sim = computeTokenSimilarity(
      "Cancel anytime from Billing Settings",
      "You can cancel anytime in Billing Settings"
    );
    expect(sim).toBeGreaterThan(0.6);

    const res = evaluateAssertion(
      { type: "similarity", value: "Refunds are issued within 14 days", threshold: 0.6 },
      { ...baseResponse, output: "Refunds are issued within 14 days of purchase." }
    );
    expect(res.passed).toBe(true);
  });
});
