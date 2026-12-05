import { describe, expect, it } from "vitest";
import { evaluateLlmRubric } from "../src/evaluators/llm-judge.js";
import type { LLMProvider } from "../src/providers/base.js";
import { MockProvider } from "../src/providers/mock.js";
import type { ProviderResponse } from "../src/types.js";

const candidateResponse: ProviderResponse = {
  output: "Access tokens expire in 15 minutes.",
  latencyMs: 25,
  promptTokens: 15,
  completionTokens: 8,
  costUsd: 0.00001,
  model: "mock-fast",
};

describe("evaluateLlmRubric", () => {
  it("parses fenced JSON surrounded by prose and compares against threshold", async () => {
    const judge: LLMProvider = {
      name: "stub-judge",
      async complete() {
        return {
          output:
            'Here is my grading:\n```json\n{"score":0.85,"passed":true,"reason":"Accurate TTL stated"}\n```\nDone.',
          latencyMs: 10,
          promptTokens: 50,
          completionTokens: 20,
          costUsd: 0.0001,
          model: "stub",
        };
      },
    };

    const passRes = await evaluateLlmRubric(
      { type: "llm-rubric", rubric: "Must state TTL", threshold: 0.8 },
      "What is the TTL?",
      candidateResponse,
      judge
    );
    expect(passRes.passed).toBe(true);
    expect(passRes.score).toBe(0.85);

    const failRes = await evaluateLlmRubric(
      { type: "llm-rubric", rubric: "Must state TTL", threshold: 0.9 },
      "What is the TTL?",
      candidateResponse,
      judge
    );
    expect(failRes.passed).toBe(false);
  });

  it("does not collide with MockProvider prompt rules", async () => {
    const mock = new MockProvider({
      type: "mock",
      model: "mock-fast",
      simulatedLatencyMs: 1,
      responses: {
        "What is the TTL": "Non-JSON candidate reply",
      },
    });

    const res = await evaluateLlmRubric(
      { type: "llm-rubric", rubric: "Check clarity" },
      "What is the TTL?",
      candidateResponse,
      mock
    );
    expect(res.passed).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(0.7);
  });

  it("fails gracefully when judge returns invalid JSON", async () => {
    const badJudge: LLMProvider = {
      name: "bad-judge",
      async complete() {
        return {
          output: "not json at all",
          latencyMs: 5,
          promptTokens: 10,
          completionTokens: 5,
          costUsd: 0,
          model: "stub",
        };
      },
    };

    const res = await evaluateLlmRubric(
      { type: "llm-rubric", rubric: "Check" },
      "Prompt",
      candidateResponse,
      badJudge
    );
    expect(res.passed).toBe(false);
    expect(res.message).toContain("valid JSON");
  });
});
