import { describe, expect, it } from "vitest";
import { formatJUnitReport } from "../src/reporters/junit.js";
import type { EvalRunReport } from "../src/types.js";

describe("formatJUnitReport", () => {
  it("separates assertion failures from runtime errors and strips illegal XML chars", () => {
    const report: EvalRunReport = {
      runId: "r1",
      timestamp: "2026-12-06T00:00:00.000Z",
      suiteName: 'CI & "Suite"',
      provider: { type: "mock", model: "mock-fast" },
      durationMs: 150,
      summary: {
        totalCases: 3,
        passedCases: 1,
        failedCases: 2,
        passRate: 1 / 3,
        avgScore: 0.33,
        avgLatencyMs: 50,
        p50LatencyMs: 50,
        p95LatencyMs: 90,
        totalPromptTokens: 30,
        totalCompletionTokens: 15,
        totalCostUsd: 0.0001,
        byTag: [],
      },
      cases: [
        {
          id: "ok",
          name: "Passes",
          tags: [],
          renderedPrompt: "p",
          output: "ok",
          passed: true,
          score: 1,
          latencyMs: 20,
          promptTokens: 10,
          completionTokens: 5,
          costUsd: 0.00003,
          assertions: [],
        },
        {
          id: "assert-fail",
          name: "Assertion fail",
          tags: [],
          renderedPrompt: "p",
          output: "bad\x00\x1b[31m",
          passed: false,
          score: 0,
          latencyMs: 30,
          promptTokens: 10,
          completionTokens: 5,
          costUsd: 0.00003,
          assertions: [
            {
              type: "contains",
              passed: false,
              score: 0,
              message: 'Expected "good" <tag>',
            },
          ],
        },
        {
          id: "runtime-err",
          name: "Provider error",
          tags: [],
          renderedPrompt: "p",
          output: "",
          passed: false,
          score: 0,
          latencyMs: 0,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          assertions: [],
          error: "HTTP 503",
        },
      ],
    };

    const xml = formatJUnitReport(report);
    expect(xml).toContain('failures="1" errors="1"');
    expect(xml).toContain('<failure message="contains: Expected &quot;good&quot; &lt;tag&gt;"');
    expect(xml).toContain('<error message="HTTP 503" type="RuntimeError">');
    expect(xml).not.toContain("\x00");
    expect(xml).not.toContain("\x1b[31m");
  });
});
