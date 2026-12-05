# EvalForge

[![CI](https://github.com/Ko4ergaaa/evalforge/actions/workflows/ci.yml/badge.svg)](https://github.com/Ko4ergaaa/evalforge/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](package.json)
[![Zero Runtime Deps](https://img.shields.io/badge/dependencies-0-success)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**EvalForge** is a lightweight, zero-runtime-dependency TypeScript CLI and evaluation framework for LLM prompt engineering, multi-model matrix benchmarking, LLM-as-a-Judge grading, cost/latency telemetry, and CI/CD quality gating.

Built for teams shipping AI features who want **deterministic + LLM-rubric prompt testing**, **p50/p95 latency & USD cost tracking**, **multi-model benchmarks**, **baseline regression diffs**, and **self-contained HTML / Markdown / JUnit XML / Web Dashboard reports** without heavy Python or SaaS lock-in.

---

## Architecture

```mermaid
flowchart LR
    Config["Eval Suite (.eval.json) + JSONL/CSV"] --> Loader["Schema & Config Validator"]
    Loader --> Runner["Concurrent Runner / Matrix Bench"]
    Runner --> Template["Prompt Templater ({{var}})"]
    Template --> Provider{"Provider Adapter"}
    Provider -->|HTTPS| OpenAI["OpenAI / Compatible API"]
    Provider -->|HTTPS| Anthropic["Anthropic Messages API"]
    Provider -->|HTTPS| Gemini["Google Gemini API"]
    Provider -->|Offline| Mock["Deterministic Mock Provider"]
    OpenAI & Anthropic & Gemini & Mock --> Metrics["Latency, Tokens & USD Cost"]
    Metrics --> Assertions["11 Evaluators (10 Deterministic + LLM-as-a-Judge)"]
    Assertions --> Report["EvalRunReport / BenchmarkReport"]
    Report --> Diff["Baseline Regression Diff"]
    Report --> Reporters["Console / JSON / MD / HTML / JUnit XML"]
    Report --> Dashboard["Local Web Dashboard (evalforge serve)"]
```

---

## Key Features

- **Zero Runtime Dependencies**: Built purely on Node.js (`>=20`) native `fetch`, `node:http`, `parseArgs`, `crypto`, and `fs` — fast installs, tiny Docker image, minimal supply-chain surface.
- **11 Built-In Assertions**: String matching, regex, JSON syntax & schema validation, token cosine similarity, word-count bounds, latency/cost SLO budgets, plus **`llm-rubric` (LLM-as-a-Judge)** grading.
- **4 Provider Adapters**: **OpenAI** (including `o1`/`o3`/`o4` reasoning models & OpenAI-compatible Ollama/vLLM/OpenRouter endpoints), **Anthropic**, **Google Gemini**, and a deterministic **Mock** provider for offline CI.
- **External Datasets (JSONL & CSV)**: Load hundreds of test rows from `.jsonl` or RFC-4180 `.csv` files with shared `defaultTags` and `defaultAssertions`.
- **Multi-Model Matrix Benchmarking (`evalforge bench`)**: Compare models side-by-side on pass rate, score, `p50`/`p95` latency, and cost, with automatic winner highlights.
- **Local Observability Web Dashboard (`evalforge serve`)**: Zero-dependency `node:http` UI to inspect run history, view case outputs, and compute live regression diffs.
- **CI/CD Regression Gating & JUnit XML**: Compare against a saved `baseline.json` (`--baseline`, `--fail-on-regression`, `--score-tolerance`) and emit JUnit XML (`--format junit`) for GitHub Actions / GitLab / Jenkins.
- **IDE JSON Schema**: Shipped [`evalforge.schema.json`](evalforge.schema.json) for instant autocomplete and validation in VS Code and JetBrains IDEs.

---

## Quickstart

```bash
# 1. Install & build
npm install
npm run build

# 2. Run the 8-case customer support demo (Console, JSON, Markdown, HTML, JUnit XML)
npm run demo

# 3. Run the 6-case RAG multi-model benchmark demo (JSONL dataset + llm-rubric)
npm run bench:demo

# 4. Launch the interactive local web dashboard
node dist/cli.js serve .evalforge-out
```

Sample terminal output from `npm run demo`:

```text
EvalForge | customer-support-triage-agent v1.2.0
Provider: mock/mock-fast | Run: 873271ff | Duration: 42ms
------------------------------------------------------------------------------
PASS  billing-duplicate-charge-json - Extracts structured JSON triage for duplicate billing
      score=1.00  25.5ms  $0.000025
...
Summary: 8/8 passed (100.0%)  |  Avg Score: 1.00
Latency: avg=20.6ms  p50=20.6ms  p95=25.6ms
Usage:   tokens=696 (386 in / 310 out)  |  Est. Cost: $0.000244
```

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `evalforge init [path]` | Generate a starter `evalforge.json` suite with `$schema` |
| `evalforge run <config>` | Execute an evaluation suite and generate reports |
| `evalforge bench <config>` | Benchmark multiple models side-by-side (`--models` or `suite.benchmarks`) |
| `evalforge diff <baseline> <current>` | Compare two `report.json` files and detect regressions |
| `evalforge list <config>` | List all test cases and tags in a suite |
| `evalforge serve [dir]` | Start local HTTP observability dashboard (`http://127.0.0.1:4173`) |

### `run` Options

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--tag <name>` | all | Filter cases by tag (repeatable) |
| `--concurrency <n>` | `4` | Maximum parallel test cases |
| `--format <fmt>` | `console` | `console`, `json`, `markdown`, `html`, `junit`, or `all` |
| `--output-dir <dir>` | `.evalforge-out` | Directory for generated report files |
| `--baseline <file>` | — | Compare current run against a baseline `report.json` |
| `--score-tolerance <n>` | `0` | Max allowed score drop on passing cases before flagging regression |
| `--fail-on-regression` | `false` | Exit with code `1` if any regression vs baseline is detected |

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
| `llm-rubric` | `rubric`, `threshold?`, `judgeProvider?` | Grades candidate output on `0.0..1.0` using an LLM judge (default threshold `0.7`) |

---

## Provider Configuration

### OpenAI / Compatible (Ollama, vLLM, OpenRouter)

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

### Google Gemini

```json
{
  "type": "gemini",
  "model": "gemini-2.5-flash",
  "apiKeyEnv": "GEMINI_API_KEY",
  "temperature": 0
}
```

---

## GitHub Actions CI/CD Integration

```yaml
- name: Run LLM Evaluations & Post PR Summary
  env:
    OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
  run: |
    npx evalforge run evals/prod.eval.json \
      --baseline evals/baseline.json \
      --format all \
      --fail-on-regression
    cat .evalforge-out/report.md >> "$GITHUB_STEP_SUMMARY"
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
import { loadSuite, runSuite, runBenchmark, startDashboardServer } from "evalforge";

const suite = await loadSuite("examples/rag-benchmark.eval.json");
const report = await runSuite(suite, { concurrency: 4 });
const matrix = await runBenchmark(suite, suite.benchmarks ?? [suite.provider]);

console.log(`Pass rate: ${(report.summary.passRate * 100).toFixed(1)}%`);
console.log(`Fastest model: ${matrix.winners.fastestP50}`);
```

---

## Roadmap

- [x] LLM-as-a-Judge evaluator (`llm-rubric`) using secondary grading models
- [x] CSV / JSONL dataset loaders for large-scale evaluation suites
- [x] Matrix benchmarking across multiple models in a single command (`evalforge bench`)
- [x] Local web observability dashboard (`evalforge serve`) & JUnit XML CI reports
- [ ] Streaming TTFT (Time-To-First-Token) telemetry for SSE endpoints

---

## License

[MIT](LICENSE)
