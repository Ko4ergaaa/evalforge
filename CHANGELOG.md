# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] - 2026-12-06

### Added
- **Google Gemini Provider** (`GeminiProvider`) using native `fetch` and `x-goog-api-key` headers with safety-block handling and `models/*` pricing normalization.
- **External Dataset Loaders** (`loadDatasetCases`, `parseCsv`) supporting JSONL and RFC-4180 CSV datasets with `defaultTags` and `defaultAssertions`.
- **LLM-as-a-Judge Evaluator** (`llm-rubric` via `evaluateLlmRubric` and `evaluateAssertionAsync`) with customizable rubrics, thresholds, and `judgeProvider`.
- **Multi-Model Matrix Benchmarking** (`runBenchmark` and `evalforge bench`) with Console, Markdown, JSON, and HTML matrix comparison reports and winner ranking.
- **JUnit XML Reporter** (`formatJUnitReport`, `--format junit`, and included in `--format all`) separating assertion failures from runtime errors.
- **Local Web Observability Dashboard** (`startDashboardServer` and `evalforge serve`) with run history, KPIs, case inspector, and interactive 2-run diff comparison.
- **JSON Schema** (`evalforge.schema.json`) for IDE autocomplete and validation.

### Fixed
- Longest-prefix matching in `getModelPricing` so `gpt-4o-mini-*` and `gpt-4.1-mini-*` resolve accurately instead of matching base `gpt-4o` / `gpt-4.1`.
- OpenAI reasoning model compatibility (`o1`/`o3`/`o4` models omit `temperature` and use `max_completion_tokens`).
- Symlink-safe CLI binary detection via `realpathSync`, `--score-tolerance` wiring, and non-zero exit when `--tag` matches zero cases.
- `MockProvider` judge-prompt detection priority and assertion parameter validation guards.

## [0.1.0] - 2026-12-06

### Added
- Core TypeScript evaluation runner with bounded concurrency (`runSuite`) and `{{variable}}` prompt templating.
- Ten built-in deterministic assertion evaluators (`contains`, `not-contains`, `exact`, `regex`, `json-valid`, `json-schema`, `latency-ms`, `cost-usd`, `word-count`, `similarity`).
- Native HTTP adapters for OpenAI and Anthropic Messages API, plus deterministic `mock` provider.
- Token and USD cost estimator, `p50`/`p95` latency telemetry, baseline regression diffing (`compareRuns`), and Console/JSON/Markdown/HTML reporters.
- CLI (`init`, `run`, `diff`, `list`), GitHub Actions CI workflow, Dockerfile, and Vitest test suite.
