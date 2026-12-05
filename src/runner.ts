import { randomUUID } from "node:crypto";
import { evaluateAssertionAsync } from "./evaluators/assertions.js";
import { createProvider, type LLMProvider } from "./providers/base.js";
import { renderTemplate } from "./template.js";
import type {
  CaseResult,
  EvalCase,
  EvalRunReport,
  EvalSuite,
  SuiteSummary,
  TagSummary,
} from "./types.js";

/**
 * Options controlling suite execution.
 */
export interface RunSuiteOptions {
  /** Filter cases to those matching any of the given tags. */
  tags?: string[];
  /** Maximum concurrent evaluations (default 4). */
  concurrency?: number;
  /** Optional pre-built provider instance (useful for testing/custom providers). */
  provider?: LLMProvider;
}

/**
 * Computes percentile over an unsorted numeric array using linear interpolation.
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  const lowVal = sorted[low] ?? 0;
  const highVal = sorted[high] ?? lowVal;
  if (low === high) return lowVal;
  return lowVal + (highVal - lowVal) * (rank - low);
}

function summarizeResults(results: CaseResult[]): SuiteSummary {
  const totalCases = results.length;
  const passedCases = results.filter((r) => r.passed).length;
  const failedCases = totalCases - passedCases;
  const passRate = totalCases > 0 ? passedCases / totalCases : 0;

  const avgScore =
    totalCases > 0
      ? results.reduce((acc, r) => acc + r.score, 0) / totalCases
      : 0;

  const latencies = results.map((r) => r.latencyMs);
  const avgLatencyMs =
    totalCases > 0
      ? latencies.reduce((acc, l) => acc + l, 0) / totalCases
      : 0;

  const totalPromptTokens = results.reduce((acc, r) => acc + r.promptTokens, 0);
  const totalCompletionTokens = results.reduce((acc, r) => acc + r.completionTokens, 0);
  const totalCostUsd = results.reduce((acc, r) => acc + r.costUsd, 0);

  const tagMap = new Map<string, CaseResult[]>();
  for (const r of results) {
    for (const tag of r.tags) {
      const list = tagMap.get(tag) ?? [];
      list.push(r);
      tagMap.set(tag, list);
    }
  }

  const byTag: TagSummary[] = Array.from(tagMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tag, tagResults]) => {
      const count = tagResults.length;
      const passed = tagResults.filter((r) => r.passed).length;
      const latencySum = tagResults.reduce((acc, r) => acc + r.latencyMs, 0);
      const costSum = tagResults.reduce((acc, r) => acc + r.costUsd, 0);
      return {
        tag,
        totalCases: count,
        passedCases: passed,
        passRate: count > 0 ? passed / count : 0,
        avgLatencyMs: count > 0 ? latencySum / count : 0,
        totalCostUsd: costSum,
      };
    });

  return {
    totalCases,
    passedCases,
    failedCases,
    passRate,
    avgScore,
    avgLatencyMs,
    p50LatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    totalPromptTokens,
    totalCompletionTokens,
    totalCostUsd,
    byTag,
  };
}

async function evaluateSingleCase(
  evalCase: EvalCase,
  suite: EvalSuite,
  provider: LLMProvider
): Promise<CaseResult> {
  const caseName = evalCase.name ?? evalCase.id;
  const tags = evalCase.tags ?? [];
  const rawTemplate = evalCase.prompt ?? suite.promptTemplate ?? "";

  let renderedPrompt = "";
  try {
    renderedPrompt = renderTemplate(rawTemplate, evalCase.variables ?? {});
  } catch (err) {
    return {
      id: evalCase.id,
      name: caseName,
      tags,
      renderedPrompt: rawTemplate,
      output: "",
      passed: false,
      score: 0,
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      assertions: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  try {
    const response = await provider.complete(renderedPrompt, {
      systemPrompt: evalCase.systemPrompt ?? suite.provider.systemPrompt,
      temperature: suite.provider.temperature,
      maxTokens: suite.provider.maxTokens,
    });

    const assertions = await Promise.all(
      evalCase.assertions.map((assertion) =>
        evaluateAssertionAsync(assertion, response, { renderedPrompt, provider })
      )
    );

    const passed = assertions.every((a) => a.passed);

    let totalWeight = 0;
    let weightedSum = 0;
    for (let i = 0; i < evalCase.assertions.length; i++) {
      const weight = evalCase.assertions[i]?.weight ?? 1;
      const result = assertions[i];
      if (result) {
        weightedSum += result.score * weight;
        totalWeight += weight;
      }
    }
    const score = totalWeight > 0 ? weightedSum / totalWeight : passed ? 1 : 0;

    return {
      id: evalCase.id,
      name: caseName,
      tags,
      renderedPrompt,
      output: response.output,
      passed,
      score: Number(score.toFixed(4)),
      latencyMs: Number(response.latencyMs.toFixed(2)),
      promptTokens: response.promptTokens,
      completionTokens: response.completionTokens,
      costUsd: response.costUsd,
      assertions,
    };
  } catch (err) {
    return {
      id: evalCase.id,
      name: caseName,
      tags,
      renderedPrompt,
      output: "",
      passed: false,
      score: 0,
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      costUsd: 0,
      assertions: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Runs an EvalSuite with bounded concurrency and produces an EvalRunReport.
 */
export async function runSuite(
  suite: EvalSuite,
  options: RunSuiteOptions = {}
): Promise<EvalRunReport> {
  const provider = options.provider ?? createProvider(suite.provider);
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? 4));

  const filterTags = options.tags?.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const selectedCases =
    filterTags && filterTags.length > 0
      ? suite.cases.filter((c) =>
          (c.tags ?? []).some((t) => filterTags.includes(t.toLowerCase()))
        )
      : suite.cases;

  const started = performance.now();
  const results: Array<CaseResult | undefined> = new Array(selectedCases.length);
  let nextIndex = 0;

  const workerCount = Math.min(concurrency, Math.max(1, selectedCases.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const currentIdx = nextIndex;
      nextIndex += 1;
      const evalCase = selectedCases[currentIdx];
      if (!evalCase) break;
      results[currentIdx] = await evaluateSingleCase(evalCase, suite, provider);
    }
  });

  await Promise.all(workers);

  const finalizedResults = results.filter((r): r is CaseResult => r !== undefined);
  const durationMs = Number((performance.now() - started).toFixed(2));
  const summary = summarizeResults(finalizedResults);

  return {
    runId: randomUUID(),
    timestamp: new Date().toISOString(),
    suiteName: suite.name,
    suiteVersion: suite.version,
    provider: {
      type: suite.provider.type,
      model: suite.provider.model,
    },
    durationMs,
    summary,
    cases: finalizedResults,
  };
}
