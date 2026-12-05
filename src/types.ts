/**
 * Supported LLM provider types.
 */
export type ProviderType = "openai" | "anthropic" | "gemini" | "mock";

/**
 * Configuration for the LLM provider used in an evaluation suite.
 */
export interface ProviderConfig {
  /** Optional display label for multi-model benchmarks (defaults to `<type>/<model>`). */
  label?: string;
  /** Provider backend identifier. */
  type: ProviderType;
  /** Model identifier (e.g., "gpt-4o-mini", "claude-3-5-sonnet-latest", "mock-fast"). */
  model: string;
  /** Optional custom API base URL (for OpenAI-compatible endpoints like Ollama/OpenRouter). */
  baseUrl?: string;
  /** Environment variable name holding the API key. */
  apiKeyEnv?: string;
  /** Optional system prompt applied to all cases unless overridden. */
  systemPrompt?: string;
  /** Sampling temperature (0 to 2). */
  temperature?: number;
  /** Maximum output tokens per completion. */
  maxTokens?: number;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
  /** Maximum retries on transient HTTP 429/5xx errors. */
  maxRetries?: number;
  /** Mock provider rule map: substring or regex pattern -> deterministic output. */
  responses?: Record<string, string>;
  /** Simulated per-request latency (ms) for mock provider. */
  simulatedLatencyMs?: number;
}

/**
 * Supported assertion types for evaluating LLM outputs.
 */
export type AssertionType =
  | "contains"
  | "not-contains"
  | "exact"
  | "regex"
  | "json-valid"
  | "json-schema"
  | "latency-ms"
  | "cost-usd"
  | "word-count"
  | "similarity"
  | "llm-rubric";

/**
 * Primitive JSON field types supported by the `json-schema` assertion.
 */
export type JsonFieldType = "string" | "number" | "boolean" | "object" | "array" | "null";

/**
 * Lightweight schema specification for `json-schema` assertions.
 */
export interface SimpleJsonSchema {
  /** Top-level property names that must exist in the parsed JSON object. */
  required?: string[];
  /** Expected types for specific top-level properties. */
  properties?: Record<string, JsonFieldType>;
}

/**
 * Single assertion rule evaluated against a model response.
 */
export interface Assertion {
  /** Assertion type identifier. */
  type: AssertionType;
  /** Expected value, pattern, or threshold depending on assertion type. */
  value?: string | number;
  /** Case sensitivity flag for string matching assertions (`contains`, `not-contains`, `exact`). */
  caseSensitive?: boolean;
  /** Minimum word count for `word-count` assertion. */
  min?: number;
  /** Maximum word count for `word-count` assertion. */
  max?: number;
  /** Similarity threshold in [0, 1] for `similarity` assertion (default 0.5). */
  threshold?: number;
  /** Schema definition for `json-schema` assertion. */
  schema?: SimpleJsonSchema;
  /** Natural-language grading rubric for `llm-rubric` assertion. */
  rubric?: string;
  /** Optional dedicated judge provider configuration for `llm-rubric`. */
  judgeProvider?: ProviderConfig;
  /** Optional weight for weighted score aggregation (default 1). */
  weight?: number;
  /** Optional human-readable description of what this assertion checks. */
  description?: string;
}

/**
 * A single evaluation test case.
 */
export interface EvalCase {
  /** Unique case identifier within the suite. */
  id: string;
  /** Optional human-readable test name. */
  name?: string;
  /** Case-specific prompt template (overrides suite-level promptTemplate if provided). */
  prompt?: string;
  /** Template variables injected into the prompt template. */
  variables?: Record<string, string | number | boolean>;
  /** Optional case-level system prompt override. */
  systemPrompt?: string;
  /** Optional tags for filtering and grouped reporting. */
  tags?: string[];
  /** Assertions evaluated against the model response. */
  assertions: Assertion[];
}

/**
 * External dataset source for loading test cases from JSONL or CSV files.
 */
export interface DatasetConfig {
  /** Path to the dataset file (resolved relative to suite config file). */
  path: string;
  /** Explicit format override; inferred from file extension if omitted. */
  format?: "jsonl" | "csv";
  /** Default tags attached to each imported dataset case. */
  defaultTags?: string[];
  /** Default assertions attached to rows that do not define custom assertions. */
  defaultAssertions?: Assertion[];
}

/**
 * Root evaluation suite definition loaded from a `.eval.json` / `evalforge.json` config.
 */
export interface EvalSuite {
  /** Suite name displayed in CLI and reports. */
  name: string;
  /** Optional description of the evaluation target. */
  description?: string;
  /** Suite version tag for tracking prompt iterations. */
  version?: string;
  /** Default prompt template supporting `{{variable}}` placeholders. */
  promptTemplate?: string;
  /** Provider configuration. */
  provider: ProviderConfig;
  /** Optional external dataset configuration (JSONL / CSV). */
  dataset?: DatasetConfig;
  /** Optional list of provider configs for multi-model matrix benchmarking. */
  benchmarks?: ProviderConfig[];
  /** List of test cases to execute. */
  cases: EvalCase[];
}

/**
 * Normalized response returned by an LLMProvider.
 */
export interface ProviderResponse {
  /** Raw text completion returned by the model. */
  output: string;
  /** Measured end-to-end latency in milliseconds. */
  latencyMs: number;
  /** Prompt token count (from API usage or heuristic fallback). */
  promptTokens: number;
  /** Completion token count (from API usage or heuristic fallback). */
  completionTokens: number;
  /** Estimated USD cost for this completion. */
  costUsd: number;
  /** Model identifier reported by the provider. */
  model: string;
}

/**
 * Result of evaluating a single assertion.
 */
export interface AssertionResult {
  type: AssertionType;
  passed: boolean;
  /** Normalized score in [0, 1]. */
  score: number;
  message: string;
  expected?: string;
  actual?: string;
}

/**
 * Result of executing and evaluating a single test case.
 */
export interface CaseResult {
  id: string;
  name: string;
  tags: string[];
  renderedPrompt: string;
  output: string;
  passed: boolean;
  /** Average assertion score in [0, 1]. */
  score: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  assertions: AssertionResult[];
  error?: string;
}

/**
 * Aggregated metrics for a specific tag.
 */
export interface TagSummary {
  tag: string;
  totalCases: number;
  passedCases: number;
  passRate: number;
  avgLatencyMs: number;
  totalCostUsd: number;
}

/**
 * Aggregated telemetry and pass/fail metrics for an entire suite run.
 */
export interface SuiteSummary {
  totalCases: number;
  passedCases: number;
  failedCases: number;
  passRate: number;
  avgScore: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalCostUsd: number;
  byTag: TagSummary[];
}

/**
 * Complete persisted evaluation run report.
 */
export interface EvalRunReport {
  runId: string;
  timestamp: string;
  suiteName: string;
  suiteVersion?: string;
  provider: {
    type: ProviderType;
    model: string;
  };
  durationMs: number;
  summary: SuiteSummary;
  cases: CaseResult[];
}

/**
 * Case-level change between a baseline run and a current run.
 */
export interface RegressionItem {
  id: string;
  name: string;
  baselinePassed: boolean;
  currentPassed: boolean;
  baselineScore: number;
  currentScore: number;
  latencyDeltaMs: number;
  costDeltaUsd: number;
}

/**
 * Full comparison diff between two evaluation runs.
 */
export interface RegressionDiff {
  baselineRunId: string;
  currentRunId: string;
  baselineTimestamp: string;
  currentTimestamp: string;
  passRateDelta: number;
  avgScoreDelta: number;
  avgLatencyDeltaMs: number;
  totalCostDeltaUsd: number;
  hasRegression: boolean;
  regressions: RegressionItem[];
  improvements: RegressionItem[];
  unchangedCount: number;
  addedIds: string[];
  removedIds: string[];
}

/**
 * Single model entry inside a multi-model BenchmarkReport.
 */
export interface ModelBenchmarkEntry {
  label: string;
  provider: {
    type: ProviderType;
    model: string;
  };
  report: EvalRunReport;
}

/**
 * Aggregated multi-model matrix benchmark report.
 */
export interface BenchmarkReport {
  benchmarkId: string;
  timestamp: string;
  suiteName: string;
  durationMs: number;
  models: ModelBenchmarkEntry[];
  winners: {
    bestPassRate: string;
    bestScore: string;
    fastestP50: string;
    lowestCost: string;
  };
}
