# EvalForge

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](package.json)
[![Zero Runtime Deps](https://img.shields.io/badge/dependencies-0-success)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**EvalForge** is a lightweight, zero-runtime-dependency TypeScript CLI and evaluation framework for LLM prompt engineering, regression testing, cost/latency telemetry, and CI/CD quality gating.

Built for teams shipping AI features who want **deterministic prompt testing**, **p50/p95 latency & USD cost tracking**, **baseline regression diffs**, and **self-contained HTML / Markdown / JSON reports** without heavy Python/SaaS infrastructure.

---

## Architecture

```mermaid
flowchart LR
    Config["Eval Suite (.eval.json)"] --> Loader["Config Validator"]
    Loader --> Runner["Concurrent Runner"]
    Runner --> Template["Prompt Templater ({{var}})"]
    Template --> Provider{"Provider Adapter"}
    Provider -->|HTTPS| OpenAI["OpenAI / Compatible API"]
    Provider -->|HTTPS| Anthropic["Anthropic Messages API"]
    Provider -->|Offline| Mock["Deterministic Mock Provider"]
    OpenAI & Anthropic & Mock --> Metrics["Latency, Tokens & USD Cost"]
    Metrics --> Assertions["Assertion Engine (10 Evaluators)"]
    Assertions --> Report["EvalRunReport"]
    Report --> Diff["Baseline Regression Diff"]
    Report --> Reporters["Console / JSON / Markdown / HTML"]
```

---

## Key Features

- **Zero Runtime Dependencies**: Built purely on Node.js (`>=20`) native `fetch`, `parseArgs`, `crypto`, and `fs` — fast installs, tiny Docker image, minimal supply-chain surface.
- **10 Built-In Assertions**: String matching, regex, JSON syntax & schema validation, token cosine similarity, word-count bounds, and latency/cost SLO budgets.
- **Multi-Provider Support**: Works out of the box with **OpenAI**, **Anthropic**, any **OpenAI-compatible endpoint** (Ollama, vLLM, OpenRouter, Together), and a deterministic **Mock** provider for offline CI.
- **Observability & Telemetry**: Tracks per-case and suite-wide `p50` / `p95` latency, prompt & completion tokens, estimated USD cost, and per-tag pass rates.
- **Regression Gating for CI/CD**: Compare any run against a saved `baseline.json` (`--baseline` + `--fail-on-regression` or `evalforge diff`) and fail PR builds when quality drops.
- **4 Report Formats**: ANSI terminal output, machine-readable JSON, PR-ready GitHub-flavored Markdown, and an interactive dark-mode HTML dashboard with search, tag filtering, and prompt/output inspection.

---

## Quickstart

```bash
# 1. Install & build
npm install
npm run build

# 2. Run the 8-case customer support demo (uses built-in mock provider, no API key needed)
npm run demo
```

This executes [`examples/support-agent.eval.json`](examples/support-agent.eval.json) and writes:
- `.evalforge-out/report.json`
- `.evalforge-out/report.md`
- `.evalforge-out/report.html`

You can also scaffold a new suite anywhere:

```bash
node dist/cli.js init my-suite.eval.json
node dist/cli.js run my-suite.eval.json --format all
```

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `evalforge init [path]` | Generate a starter `evalforge.json` evaluation suite |
| `evalforge run <config>` | Execute an evaluation suite and output reports |
| `evalforge diff <baseline> <current>` | Compare two `report.json` files and detect regressions |
| `evalforge list <config>` | List all test cases and tags in a suite |

### `run` Options

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--tag <name>` | all | Filter cases by tag (repeatable) |
| `--concurrency <n>` | `4` | Maximum parallel test cases |
| `--format <fmt>` | `console` | `console`, `json`, `markdown`, `html`, or `all` |
| `--output-dir <dir>` | `.evalforge-out` | Directory for generated report files |
| `--baseline <file>` | — | Compare current run against a baseline `report.json` |
| `--fail-on-regression` | `false` | Exit with code `1` if any case regresses vs baseline |

---

## Assertion Reference

| Type | Parameters | Purpose |
| :--- | :--- | :--- |
| `contains` | `value`, `caseSensitive?` | Checks that model output contains substring |
| `not-contains` | `value`, `caseSensitive?` | Ensures forbidden text or leaked secrets are absent |
| `exact` | `value`, `caseSensitive?` | Exact trimmed string match |
| `regex` | `value`, `caseSensitive?` | Regular expression match |
| `json-valid` | — | Validates JSON syntax (automatically strips Markdown fences) |
| `json-schema` | `schema: { required, properties }` | Verifies required keys and primitive types (`string`, `number`, `boolean`, `array`, `object`, `null`) |
| `similarity` | `value`, `threshold?` | Term-frequency cosine similarity against reference text (default `0.5`) |
| `word-count` | `min?`, `max?` | Enforces response length bounds |
| `latency-ms` | `value` | Enforces max response latency SLO (ms) |
| `cost-usd` | `value` | Enforces max estimated cost per call (USD) |

---

## Provider Configuration

### OpenAI

```json
{
  "type": "openai",
  "model": "gpt-4o-mini",
  "apiKeyEnv": "OPENAI_API_KEY",
  "temperature": 0
}
```

### Anthropic

```json
{
  "type": "anthropic",
  "model": "claude-3-5-sonnet-latest",
  "apiKeyEnv": "ANTHROPIC_API_KEY",
  "maxTokens": 1024
}
```

### Local Models (Ollama / vLLM / OpenRouter)

```json
{
  "type": "openai",
  "model": "llama-3.3-70b",
  "baseUrl": "http://localhost:11434/v1",
  "apiKeyEnv": "OLLAMA_API_KEY"
}
```

### Deterministic Mock (Offline & CI)

```json
{
  "type": "mock",
  "model": "mock-fast",
  "simulatedLatencyMs": 15,
  "responses": {
    "refund policy": "You can request a full refund within 30 days."
  }
}
```

---

## CI/CD Regression Gating

Run EvalForge in GitHub Actions and block merges when prompt edits break previously passing cases:

```bash
evalforge run evals/prod-agent.eval.json \
  --baseline evals/baseline.report.json \
  --format all \
  --fail-on-regression
```

Or compare two saved runs directly:

```bash
evalforge diff baseline-report.json current-report.json
```

---

## Docker

```bash
docker build -t evalforge .
docker run --rm evalforge run examples/support-agent.eval.json --format console
```

---

## Programmatic API

```ts
import { loadSuite, runSuite, compareRuns } from "evalforge";

const suite = await loadSuite("examples/support-agent.eval.json");
const report = await runSuite(suite, { concurrency: 4 });
console.log(`Pass rate: ${(report.summary.passRate * 100).toFixed(1)}%`);
```

---

## Roadmap

- [ ] LLM-as-a-Judge evaluator (`llm-rubric`) using secondary grading models
- [ ] Streaming TTFT (Time-To-First-Token) telemetry for SSE endpoints
- [ ] CSV / JSONL dataset loaders for large-scale evaluation suites
- [ ] Matrix benchmarking across multiple models in a single command

---

## License

[MIT](LICENSE)
