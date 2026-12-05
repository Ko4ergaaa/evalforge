import { describe, expect, it } from "vitest";
import { formatConsoleReport } from "../src/reporters/console.js";
import { formatHtmlReport } from "../src/reporters/html.js";
import { formatJsonReport } from "../src/reporters/json.js";
import { formatMarkdownReport } from "../src/reporters/markdown.js";
import { runSuite } from "../src/runner.js";
import type { EvalSuite } from "../src/types.js";

const suite: EvalSuite = {
  name: "reporter-suite",
  version: "1.0.0",
  provider: {
    type: "mock",
    model: "mock-fast",
    simulatedLatencyMs: 2,
    responses: {
      hello: "Hello world <script>alert(1)</script>",
    },
  },
  cases: [
    {
      id: "greet",
      name: "Greeting <check>",
      tags: ["smoke"],
      prompt: "Say hello",
      assertions: [{ type: "contains", value: "Hello" }],
    },
  ],
};

describe("reporters", () => {
  it("renders console, json, markdown, and escaped html reports", async () => {
    const report = await runSuite(suite);

    const consoleOut = formatConsoleReport(report, false);
    expect(consoleOut).toContain("PASS");
    expect(consoleOut).toContain("reporter-suite");

    const jsonOut = formatJsonReport(report);
    const parsed = JSON.parse(jsonOut);
    expect(parsed.suiteName).toBe("reporter-suite");

    const mdOut = formatMarkdownReport(report);
    expect(mdOut).toContain("# EvalForge Report: reporter-suite");
    expect(mdOut).toContain("| `greet` |");

    const htmlOut = formatHtmlReport(report);
    expect(htmlOut).toContain("<!DOCTYPE html>");
    expect(htmlOut).toContain("Greeting &lt;check&gt;");
    expect(htmlOut).not.toContain("<script>alert(1)</script>");
  });
});
