import { describe, expect, it } from "vitest";
import { percentile, runSuite } from "../src/runner.js";
import type { EvalSuite } from "../src/types.js";

const sampleSuite: EvalSuite = {
  name: "runner-test-suite",
  version: "0.1.0",
  promptTemplate: "Question: {{q}}",
  provider: {
    type: "mock",
    model: "mock-fast",
    simulatedLatencyMs: 5,
    responses: {
      alpha: "Alpha answer OK",
      beta: "Beta unexpected",
    },
  },
  cases: [
    {
      id: "c1",
      name: "Alpha case",
      tags: ["core"],
      variables: { q: "alpha" },
      assertions: [{ type: "contains", value: "Alpha answer" }],
    },
    {
      id: "c2",
      name: "Beta case",
      tags: ["edge"],
      variables: { q: "beta" },
      assertions: [{ type: "contains", value: "must-exist" }],
    },
  ],
};

describe("runSuite", () => {
  it("runs all cases and computes summary metrics", async () => {
    const report = await runSuite(sampleSuite, { concurrency: 2 });
    expect(report.summary.totalCases).toBe(2);
    expect(report.summary.passedCases).toBe(1);
    expect(report.summary.failedCases).toBe(1);
    expect(report.summary.passRate).toBe(0.5);
    expect(report.summary.byTag).toHaveLength(2);
    expect(report.summary.totalCostUsd).toBeGreaterThan(0);
  });

  it("filters cases by tag", async () => {
    const report = await runSuite(sampleSuite, { tags: ["core"] });
    expect(report.summary.totalCases).toBe(1);
    expect(report.cases[0]?.id).toBe("c1");
    expect(report.summary.passedCases).toBe(1);
  });

  it("computes percentiles accurately", () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
    expect(percentile([10, 20, 30, 40, 50], 95)).toBe(48);
  });
});
