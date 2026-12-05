import { describe, expect, it } from "vitest";
import { runBenchmark } from "../src/benchmark.js";
import {
  formatConsoleBenchmark,
  formatHtmlBenchmark,
  formatMarkdownBenchmark,
} from "../src/reporters/benchmark.js";
import type { EvalSuite } from "../src/types.js";

const baseSuite: EvalSuite = {
  name: "matrix-suite",
  provider: {
    type: "mock",
    model: "mock-fast",
  },
  cases: [
    {
      id: "case-1",
      name: "Greeting check",
      prompt: "Say hello",
      assertions: [{ type: "contains", value: "Hello" }],
    },
  ],
};

describe("runBenchmark", () => {
  it("disambiguates duplicate labels and excludes broken error-only providers from speed/cost winners", async () => {
    const benchmark = await runBenchmark(baseSuite, [
      {
        type: "mock",
        model: "mock-fast",
        simulatedLatencyMs: 15,
        responses: { hello: "Hello from fast" },
      },
      {
        type: "mock",
        model: "mock-fast",
        simulatedLatencyMs: 30,
        responses: { hello: "Hello from second" },
      },
      {
        label: "broken/openai",
        type: "openai",
        model: "gpt-4o-mini",
        apiKeyEnv: "NON_EXISTENT_KEY_FOR_TEST",
      },
    ]);

    expect(benchmark.models.map((m) => m.label)).toEqual([
      "mock/mock-fast",
      "mock/mock-fast #2",
      "broken/openai",
    ]);
    expect(benchmark.winners.fastestP50).not.toBe("broken/openai");
    expect(benchmark.winners.lowestCost).not.toBe("broken/openai");
    expect(benchmark.winners.bestPassRate).toBe("mock/mock-fast");

    const consoleOut = formatConsoleBenchmark(benchmark, false);
    expect(consoleOut).toContain("EvalForge Benchmark");
    const mdOut = formatMarkdownBenchmark(benchmark);
    expect(mdOut).toContain("## Case-by-Model Matrix");
    const htmlOut = formatHtmlBenchmark(benchmark);
    expect(htmlOut).toContain("EvalForge Benchmark Matrix");
  });
});
