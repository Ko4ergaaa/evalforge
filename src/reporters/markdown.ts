import type { EvalRunReport, RegressionDiff } from "../types.js";

function escapePipes(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

/**
 * Generates a GitHub-flavored Markdown report suitable for CI job summaries and PR comments.
 */
export function formatMarkdownReport(
  report: EvalRunReport,
  diff?: RegressionDiff
): string {
  const s = report.summary;
  const passPct = (s.passRate * 100).toFixed(1);
  const statusIcon = s.failedCases === 0 ? "PASS" : "FAIL";

  const lines: string[] = [];
  lines.push(`# EvalForge Report: ${report.suiteName}`);
  lines.push("");
  lines.push(
    `**Status:** \`${statusIcon}\` | **Provider:** \`${report.provider.type}/${report.provider.model}\` | **Run ID:** \`${report.runId.slice(0, 8)}\` | **Timestamp:** ${report.timestamp}`
  );
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Metric | Value |");
  lines.push("| :--- | :--- |");
  lines.push(`| Pass Rate | **${s.passedCases}/${s.totalCases}** (${passPct}%) |`);
  lines.push(`| Average Score | ${s.avgScore.toFixed(3)} |`);
  lines.push(
    `| Latency (avg / p50 / p95) | ${s.avgLatencyMs.toFixed(1)}ms / ${s.p50LatencyMs.toFixed(1)}ms / ${s.p95LatencyMs.toFixed(1)}ms |`
  );
  lines.push(
    `| Tokens (prompt / completion) | ${s.totalPromptTokens} / ${s.totalCompletionTokens} |`
  );
  lines.push(`| Estimated Cost | $${s.totalCostUsd.toFixed(6)} |`);
  lines.push(`| Total Wall Duration | ${report.durationMs.toFixed(1)}ms |`);

  if (diff) {
    lines.push("");
    lines.push("## Baseline Comparison");
    lines.push("");
    lines.push(
      `- **Pass Rate Delta:** ${(diff.passRateDelta * 100).toFixed(2)}%`
    );
    lines.push(`- **Avg Latency Delta:** ${diff.avgLatencyDeltaMs.toFixed(1)}ms`);
    lines.push(`- **Regressions:** ${diff.regressions.length}`);
    lines.push(`- **Improvements:** ${diff.improvements.length}`);
  }

  if (s.byTag.length > 0) {
    lines.push("");
    lines.push("## Tag Breakdown");
    lines.push("");
    lines.push("| Tag | Passed | Pass Rate | Avg Latency | Cost |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const tag of s.byTag) {
      lines.push(
        `| \`${escapePipes(tag.tag)}\` | ${tag.passedCases}/${tag.totalCases} | ${(tag.passRate * 100).toFixed(1)}% | ${tag.avgLatencyMs.toFixed(1)}ms | $${tag.totalCostUsd.toFixed(6)} |`
      );
    }
  }

  lines.push("");
  lines.push("## Case Results");
  lines.push("");
  lines.push("| Case ID | Name | Status | Score | Latency | Cost |");
  lines.push("| :--- | :--- | :--- | :--- | :--- | :--- |");
  for (const c of report.cases) {
    const status = c.passed ? "PASS" : "FAIL";
    lines.push(
      `| \`${escapePipes(c.id)}\` | ${escapePipes(c.name)} | **${status}** | ${c.score.toFixed(2)} | ${c.latencyMs.toFixed(1)}ms | $${c.costUsd.toFixed(6)} |`
    );
  }

  const failed = report.cases.filter((c) => !c.passed);
  if (failed.length > 0) {
    lines.push("");
    lines.push("## Failed Case Details");
    lines.push("");
    for (const c of failed) {
      lines.push(`<details>`);
      lines.push(`<summary><code>${escapePipes(c.id)}</code> — ${escapePipes(c.name)}</summary>`);
      lines.push("");
      if (c.error) {
        lines.push(`**Error:** \`${c.error}\``);
      } else {
        for (const a of c.assertions.filter((item) => !item.passed)) {
          lines.push(`- **${a.type}**: ${a.message}`);
        }
      }
      lines.push("");
      lines.push("**Model Output:**");
      lines.push("```text");
      lines.push(c.output || "(empty)");
      lines.push("```");
      lines.push("</details>");
      lines.push("");
    }
  }

  return lines.join("\n") + "\n";
}
