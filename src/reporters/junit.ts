import type { EvalRunReport } from "../types.js";

function stripInvalidXmlChars(value: string): string {
  // Remove ANSI escape sequences and XML 1.0 illegal control characters
  return value
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Formats an EvalRunReport as standards-compliant JUnit XML for CI test integrations
 * (GitHub Actions, GitLab CI, Jenkins, CircleCI).
 */
export function formatJUnitReport(report: EvalRunReport): string {
  const s = report.summary;
  const totalSec = (report.durationMs / 1000).toFixed(4);
  const suiteName = escapeXml(report.suiteName);
  const className = escapeXml(`${report.provider.type}.${report.provider.model}`);

  const errorCount = report.cases.filter((c) => !c.passed && Boolean(c.error)).length;
  const failureCount = report.cases.filter((c) => !c.passed && !c.error).length;

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<testsuites name="${suiteName}" tests="${s.totalCases}" failures="${failureCount}" errors="${errorCount}" time="${totalSec}">`
  );
  lines.push(
    `  <testsuite name="${suiteName}" tests="${s.totalCases}" failures="${failureCount}" errors="${errorCount}" skipped="0" timestamp="${escapeXml(report.timestamp)}" time="${totalSec}">`
  );

  for (const c of report.cases) {
    const caseSec = (c.latencyMs / 1000).toFixed(4);
    const caseName = escapeXml(`${c.id}: ${c.name}`);
    if (c.passed) {
      lines.push(
        `    <testcase classname="${className}" name="${caseName}" time="${caseSec}" />`
      );
    } else if (c.error) {
      const msg = escapeXml(c.error);
      lines.push(
        `    <testcase classname="${className}" name="${caseName}" time="${caseSec}">`
      );
      lines.push(
        `      <error message="${msg}" type="RuntimeError">${msg}</error>`
      );
      lines.push("    </testcase>");
    } else {
      const failureMsgs = c.assertions
        .filter((a) => !a.passed)
        .map((a) => `${a.type}: ${a.message}`);
      const summaryMsg = escapeXml(failureMsgs[0] ?? "Case failed");
      const detailBody = escapeXml(
        [
          ...failureMsgs,
          `Score: ${c.score.toFixed(3)}`,
          `Output: ${c.output || "(empty)"}`,
        ].join("\n")
      );

      lines.push(
        `    <testcase classname="${className}" name="${caseName}" time="${caseSec}">`
      );
      lines.push(
        `      <failure message="${summaryMsg}" type="AssertionError">${detailBody}</failure>`
      );
      lines.push("    </testcase>");
    }
  }

  lines.push("  </testsuite>");
  lines.push("</testsuites>");
  return lines.join("\n") + "\n";
}
