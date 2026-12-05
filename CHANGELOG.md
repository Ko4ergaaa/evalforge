# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - 2026-12-06

### Added
- Core TypeScript evaluation runner with bounded concurrency (`runSuite`) and `{{variable}}` prompt templating.
- Ten built-in assertion evaluators: `contains`, `not-contains`, `exact`, `regex`, `json-valid`, `json-schema`, `latency-ms`, `cost-usd`, `word-count`, and `similarity`.
- Native HTTP adapters for OpenAI (and OpenAI-compatible endpoints) and Anthropic Messages API with timeout and exponential backoff retries, plus a deterministic `mock` provider for offline CI.
- Token and USD cost estimator (`MODEL_PRICING`) with p50/p95 latency telemetry and tag-level aggregation.
- Baseline regression diffing (`compareRuns`) and CI gating (`--baseline`, `--fail-on-regression`, `evalforge diff`).
- Console, JSON, GitHub-flavored Markdown, and self-contained interactive HTML reporters.
- CLI (`init`, `run`, `diff`, `list`), GitHub Actions CI workflow, Dockerfile, and Vitest test suite.
