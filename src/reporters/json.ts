import type { EvalRunReport } from "../types.js";

/**
 * Serializes an EvalRunReport to pretty-printed JSON.
 */
export function formatJsonReport(report: EvalRunReport): string {
  return JSON.stringify(report, null, 2) + "\n";
}
