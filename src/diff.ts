import type { EvalRunReport, RegressionDiff, RegressionItem } from "./types.js";

/**
 * Options for regression comparison between two evaluation runs.
 */
export interface CompareOptions {
  /** Minimum score drop (0..1) on a still-passing case to count as a score regression (optional). */
  scoreDropTolerance?: number;
}

/**
 * Compares a baseline EvalRunReport against a current EvalRunReport by case ID.
 */
export function compareRuns(
  baseline: EvalRunReport,
  current: EvalRunReport,
  options: CompareOptions = {}
): RegressionDiff {
  const baselineMap = new Map(baseline.cases.map((c) => [c.id, c]));
  const currentMap = new Map(current.cases.map((c) => [c.id, c]));

  const regressions: RegressionItem[] = [];
  const improvements: RegressionItem[] = [];
  const addedIds: string[] = [];
  const removedIds: string[] = [];
  let unchangedCount = 0;

  const tolerance = options.scoreDropTolerance ?? 0;

  for (const [id, curr] of currentMap.entries()) {
    const base = baselineMap.get(id);
    if (!base) {
      addedIds.push(id);
      continue;
    }

    const item: RegressionItem = {
      id,
      name: curr.name,
      baselinePassed: base.passed,
      currentPassed: curr.passed,
      baselineScore: base.score,
      currentScore: curr.score,
      latencyDeltaMs: Number((curr.latencyMs - base.latencyMs).toFixed(2)),
      costDeltaUsd: Number((curr.costUsd - base.costUsd).toFixed(8)),
    };

    const scoreDropped = tolerance > 0 && base.score - curr.score > tolerance;

    if ((base.passed && !curr.passed) || scoreDropped) {
      regressions.push(item);
    } else if (!base.passed && curr.passed) {
      improvements.push(item);
    } else {
      unchangedCount += 1;
    }
  }

  for (const id of baselineMap.keys()) {
    if (!currentMap.has(id)) {
      removedIds.push(id);
    }
  }

  return {
    baselineRunId: baseline.runId,
    currentRunId: current.runId,
    baselineTimestamp: baseline.timestamp,
    currentTimestamp: current.timestamp,
    passRateDelta: Number(
      (current.summary.passRate - baseline.summary.passRate).toFixed(4)
    ),
    avgScoreDelta: Number(
      (current.summary.avgScore - baseline.summary.avgScore).toFixed(4)
    ),
    avgLatencyDeltaMs: Number(
      (current.summary.avgLatencyMs - baseline.summary.avgLatencyMs).toFixed(2)
    ),
    totalCostDeltaUsd: Number(
      (current.summary.totalCostUsd - baseline.summary.totalCostUsd).toFixed(8)
    ),
    hasRegression: regressions.length > 0,
    regressions,
    improvements,
    unchangedCount,
    addedIds,
    removedIds,
  };
}
