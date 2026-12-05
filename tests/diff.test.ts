import { describe, expect, it } from "vitest";
import { compareRuns } from "../src/diff.js";
import type { EvalRunReport } from "../src/types.js";

function makeReport(
  runId: string,
  cases: Array<{ id: string; passed: boolean; score: number; latencyMs: number; costUsd: number }>
): EvalRunReport {
  const passedCases = cases.filter((c) => c.passed).length;
  const totalCases = cases.length;
  return {
    runId,
    timestamp: "2026-12-06T00:00:00.000Z",
    suiteName: "demo",
    provider: { type: "mock", model: "mock-fast" },
    durationMs: 50,
    summary: {
      totalCases,
      passedCases,
      failedCases: totalCases - passedCases,
      passRate: totalCases > 0 ? passedCases / totalCases : 0,
      avgScore:
        totalCases > 0 ? cases.reduce((s, c) => s + c.score, 0) / totalCases : 0,
      avgLatencyMs:
        totalCases > 0 ? cases.reduce((s, c) => s + c.latencyMs, 0) / totalCases : 0,
      p50LatencyMs: 10,
      p95LatencyMs: 20,
      totalPromptTokens: 100,
      totalCompletionTokens: 50,
      totalCostUsd: cases.reduce((s, c) => s + c.costUsd, 0),
      byTag: [],
    },
    cases: cases.map((c) => ({
      id: c.id,
      name: c.id,
      tags: [],
      renderedPrompt: "prompt",
      output: "output",
      passed: c.passed,
      score: c.score,
      latencyMs: c.latencyMs,
      promptTokens: 50,
      completionTokens: 25,
      costUsd: c.costUsd,
      assertions: [],
    })),
  };
}

describe("compareRuns", () => {
  it("detects regressions, improvements, added, and removed cases", () => {
    const baseline = makeReport("base-1", [
      { id: "a", passed: true, score: 1, latencyMs: 10, costUsd: 0.001 },
      { id: "b", passed: false, score: 0, latencyMs: 12, costUsd: 0.001 },
      { id: "old", passed: true, score: 1, latencyMs: 10, costUsd: 0.001 },
    ]);

    const current = makeReport("curr-2", [
      { id: "a", passed: false, score: 0.2, latencyMs: 15, costUsd: 0.002 },
      { id: "b", passed: true, score: 1, latencyMs: 11, costUsd: 0.001 },
      { id: "new", passed: true, score: 1, latencyMs: 8, costUsd: 0.001 },
    ]);

    const diff = compareRuns(baseline, current);
    expect(diff.hasRegression).toBe(true);
    expect(diff.regressions.map((r) => r.id)).toEqual(["a"]);
    expect(diff.improvements.map((i) => i.id)).toEqual(["b"]);
    expect(diff.addedIds).toEqual(["new"]);
    expect(diff.removedIds).toEqual(["old"]);
  });

  it("reports no regression when runs match", () => {
    const run = makeReport("same", [
      { id: "a", passed: true, score: 1, latencyMs: 10, costUsd: 0.001 },
    ]);
    const diff = compareRuns(run, run);
    expect(diff.hasRegression).toBe(false);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.passRateDelta).toBe(0);
  });
});
