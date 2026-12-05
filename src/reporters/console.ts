import type { EvalRunReport, RegressionDiff } from "../types.js";

function useColors(): boolean {
  if (process.env["NO_COLOR"] !== undefined) return false;
  return process.stdout.isTTY ?? true;
}

function ansi(code: string, text: string, enabled: boolean): string {
  return enabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

/**
 * Formats an EvalRunReport as a human-readable ANSI terminal summary.
 */
export function formatConsoleReport(report: EvalRunReport, color = useColors()): string {
  const lines: string[] = [];
  const bold = (s: string) => ansi("1", s, color);
  const dim = (s: string) => ansi("2", s, color);
  const green = (s: string) => ansi("32", s, color);
  const red = (s: string) => ansi("31", s, color);
  const cyan = (s: string) => ansi("36", s, color);
  const yellow = (s: string) => ansi("33", s, color);

  lines.push("");
  lines.push(
    `${bold("EvalForge")} ${dim("|")} ${cyan(report.suiteName)}${
      report.suiteVersion ? dim(` v${report.suiteVersion}`) : ""
    }`
  );
  lines.push(
    dim(
      `Provider: ${report.provider.type}/${report.provider.model} | Run: ${report.runId.slice(0, 8)} | Duration: ${report.durationMs.toFixed(0)}ms`
    )
  );
  lines.push(dim("-".repeat(78)));

  for (const c of report.cases) {
    const badge = c.passed ? green("PASS") : red("FAIL");
    const tagsStr = c.tags.length > 0 ? dim(` [${c.tags.join(", ")}]`) : "";
    const metrics = dim(
      `score=${c.score.toFixed(2)}  ${c.latencyMs.toFixed(1)}ms  $${c.costUsd.toFixed(6)}`
    );
    lines.push(`${badge}  ${bold(c.id)} ${dim("-")} ${c.name}${tagsStr}`);
    lines.push(`      ${metrics}`);

    if (c.error) {
      lines.push(`      ${red(`Error: ${c.error}`)}`);
    } else if (!c.passed) {
      for (const a of c.assertions.filter((item) => !item.passed)) {
        lines.push(`      ${red("x")} ${yellow(a.type)}: ${a.message}`);
      }
    }
  }

  const s = report.summary;
  const passPct = (s.passRate * 100).toFixed(1);
  const passColor = s.failedCases === 0 ? green : s.passRate >= 0.7 ? yellow : red;

  lines.push(dim("-".repeat(78)));
  lines.push(
    `${bold("Summary:")} ${passColor(`${s.passedCases}/${s.totalCases} passed (${passPct}%)`)}  |  Avg Score: ${s.avgScore.toFixed(2)}`
  );
  lines.push(
    `${bold("Latency:")} avg=${s.avgLatencyMs.toFixed(1)}ms  p50=${s.p50LatencyMs.toFixed(1)}ms  p95=${s.p95LatencyMs.toFixed(1)}ms`
  );
  lines.push(
    `${bold("Usage:  ")} tokens=${s.totalPromptTokens + s.totalCompletionTokens} (${s.totalPromptTokens} in / ${s.totalCompletionTokens} out)  |  Est. Cost: $${s.totalCostUsd.toFixed(6)}`
  );

  if (s.byTag.length > 0) {
    const tagSummary = s.byTag
      .map((t) => `${t.tag}: ${t.passedCases}/${t.totalCases} (${(t.passRate * 100).toFixed(0)}%)`)
      .join(" | ");
    lines.push(`${bold("Tags:   ")} ${dim(tagSummary)}`);
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Formats a RegressionDiff for terminal output.
 */
export function formatConsoleDiff(diff: RegressionDiff, color = useColors()): string {
  const lines: string[] = [];
  const bold = (s: string) => ansi("1", s, color);
  const dim = (s: string) => ansi("2", s, color);
  const green = (s: string) => ansi("32", s, color);
  const red = (s: string) => ansi("31", s, color);
  const yellow = (s: string) => ansi("33", s, color);

  const sign = (n: number, suffix = "") => (n >= 0 ? `+${n}${suffix}` : `${n}${suffix}`);

  lines.push("");
  lines.push(bold("EvalForge Regression Diff"));
  lines.push(
    dim(
      `Baseline: ${diff.baselineRunId.slice(0, 8)} (${diff.baselineTimestamp}) -> Current: ${diff.currentRunId.slice(0, 8)} (${diff.currentTimestamp})`
    )
  );
  lines.push(dim("-".repeat(78)));
  lines.push(
    `Pass Rate Delta: ${sign(Number((diff.passRateDelta * 100).toFixed(2)), "%")}  |  Avg Score Delta: ${sign(Number(diff.avgScoreDelta.toFixed(4)))}`
  );
  lines.push(
    `Avg Latency Delta: ${sign(Number(diff.avgLatencyDeltaMs.toFixed(1)), "ms")}  |  Total Cost Delta: ${sign(Number(diff.totalCostDeltaUsd.toFixed(6)), " USD")}`
  );

  if (diff.regressions.length > 0) {
    lines.push("");
    lines.push(red(bold(`Regressions (${diff.regressions.length}):`)));
    for (const r of diff.regressions) {
      lines.push(
        `  ${red("!")} ${bold(r.id)} (${r.name}): score ${r.baselineScore.toFixed(2)} -> ${r.currentScore.toFixed(2)}`
      );
    }
  }

  if (diff.improvements.length > 0) {
    lines.push("");
    lines.push(green(bold(`Improvements (${diff.improvements.length}):`)));
    for (const imp of diff.improvements) {
      lines.push(
        `  ${green("+")} ${bold(imp.id)} (${imp.name}): score ${imp.baselineScore.toFixed(2)} -> ${imp.currentScore.toFixed(2)}`
      );
    }
  }

  if (diff.addedIds.length > 0) {
    lines.push(`  ${yellow("Added cases:")} ${diff.addedIds.join(", ")}`);
  }
  if (diff.removedIds.length > 0) {
    lines.push(`  ${yellow("Removed cases:")} ${diff.removedIds.join(", ")}`);
  }

  lines.push("");
  lines.push(
    diff.hasRegression
      ? red(bold("Status: REGRESSION DETECTED"))
      : green(bold("Status: NO REGRESSIONS"))
  );
  lines.push("");
  return lines.join("\n");
}
