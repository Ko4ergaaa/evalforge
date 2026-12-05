import { randomUUID } from "node:crypto";
import { runSuite, type RunSuiteOptions } from "./runner.js";
import type {
  BenchmarkReport,
  EvalSuite,
  ModelBenchmarkEntry,
  ProviderConfig,
} from "./types.js";

function pickWinner(
  entries: ModelBenchmarkEntry[],
  selector: (e: ModelBenchmarkEntry) => number,
  mode: "max" | "min"
): string {
  const first = entries[0];
  if (!first) return "n/a";

  let best = first;
  let bestVal = selector(first);
  for (let i = 1; i < entries.length; i++) {
    const curr = entries[i];
    if (!curr) continue;
    const val = selector(curr);
    if (mode === "max" ? val > bestVal : val < bestVal) {
      best = curr;
      bestVal = val;
    }
  }
  return best.label;
}

/**
 * Executes an EvalSuite across multiple provider/model configurations
 * and ranks winners across pass rate, score, p50 latency, and cost.
 */
export async function runBenchmark(
  suite: EvalSuite,
  providers: ProviderConfig[],
  options: Omit<RunSuiteOptions, "provider"> = {}
): Promise<BenchmarkReport> {
  if (providers.length === 0) {
    throw new Error("runBenchmark requires at least one ProviderConfig.");
  }

  const started = performance.now();
  const entries: ModelBenchmarkEntry[] = [];
  const labelCounts = new Map<string, number>();

  for (const providerConfig of providers) {
    const scopedSuite: EvalSuite = {
      ...suite,
      provider: providerConfig,
    };
    const report = await runSuite(scopedSuite, options);
    const baseLabel =
      providerConfig.label && providerConfig.label.trim().length > 0
        ? providerConfig.label.trim()
        : `${providerConfig.type}/${providerConfig.model}`;
    const count = (labelCounts.get(baseLabel) ?? 0) + 1;
    labelCounts.set(baseLabel, count);
    const label = count === 1 ? baseLabel : `${baseLabel} #${count}`;

    entries.push({
      label,
      provider: {
        type: providerConfig.type,
        model: providerConfig.model,
      },
      report,
    });
  }

  const durationMs = Number((performance.now() - started).toFixed(2));
  const healthyEntries = entries.filter((e) =>
    e.report.cases.some((c) => !c.error)
  );
  const speedCostPool = healthyEntries.length > 0 ? healthyEntries : entries;

  return {
    benchmarkId: randomUUID(),
    timestamp: new Date().toISOString(),
    suiteName: suite.name,
    durationMs,
    models: entries,
    winners: {
      bestPassRate: pickWinner(entries, (e) => e.report.summary.passRate, "max"),
      bestScore: pickWinner(entries, (e) => e.report.summary.avgScore, "max"),
      fastestP50: pickWinner(speedCostPool, (e) => e.report.summary.p50LatencyMs, "min"),
      lowestCost: pickWinner(speedCostPool, (e) => e.report.summary.totalCostUsd, "min"),
    },
  };
}
