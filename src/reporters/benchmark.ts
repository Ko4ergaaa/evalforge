import type { BenchmarkReport } from "../types.js";

function useColors(): boolean {
  if (process.env["NO_COLOR"] !== undefined) return false;
  return process.stdout.isTTY ?? true;
}

function ansi(code: string, text: string, enabled: boolean): string {
  return enabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function escapePipes(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Formats a multi-model BenchmarkReport for terminal display.
 */
export function formatConsoleBenchmark(
  benchmark: BenchmarkReport,
  color = useColors()
): string {
  const bold = (s: string) => ansi("1", s, color);
  const dim = (s: string) => ansi("2", s, color);
  const green = (s: string) => ansi("32", s, color);
  const cyan = (s: string) => ansi("36", s, color);

  const lines: string[] = [];
  lines.push("");
  lines.push(
    `${bold("EvalForge Benchmark")} ${dim("|")} ${cyan(benchmark.suiteName)} ${dim(`(${benchmark.models.length} models, ${benchmark.durationMs.toFixed(0)}ms)`)}`
  );
  lines.push(dim("-".repeat(86)));
  lines.push(
    bold(
      `${"Model".padEnd(32)} ${"Pass Rate".padEnd(14)} ${"Avg Score".padEnd(11)} ${"p50 (ms)".padEnd(10)} ${"p95 (ms)".padEnd(10)} Cost (USD)`
    )
  );
  lines.push(dim("-".repeat(86)));

  for (const m of benchmark.models) {
    const s = m.report.summary;
    const passStr = `${s.passedCases}/${s.totalCases} (${(s.passRate * 100).toFixed(0)}%)`;
    lines.push(
      `${m.label.slice(0, 31).padEnd(32)} ${passStr.padEnd(14)} ${s.avgScore.toFixed(3).padEnd(11)} ${s.p50LatencyMs.toFixed(1).padEnd(10)} ${s.p95LatencyMs.toFixed(1).padEnd(10)} $${s.totalCostUsd.toFixed(6)}`
    );
  }

  lines.push(dim("-".repeat(86)));
  lines.push(
    `${bold("Winners:")} PassRate=${green(benchmark.winners.bestPassRate)} | Score=${green(benchmark.winners.bestScore)} | Fastest=${green(benchmark.winners.fastestP50)} | LowestCost=${green(benchmark.winners.lowestCost)}`
  );
  lines.push("");
  return lines.join("\n");
}

/**
 * Formats a multi-model BenchmarkReport as GitHub-flavored Markdown.
 */
export function formatMarkdownBenchmark(benchmark: BenchmarkReport): string {
  const lines: string[] = [];
  lines.push(`# EvalForge Benchmark Matrix: ${benchmark.suiteName}`);
  lines.push("");
  lines.push(
    `**Benchmark ID:** \`${benchmark.benchmarkId.slice(0, 8)}\` | **Models:** ${benchmark.models.length} | **Timestamp:** ${benchmark.timestamp}`
  );
  lines.push("");
  lines.push("## Model Comparison");
  lines.push("");
  lines.push("| Model | Pass Rate | Avg Score | p50 Latency | p95 Latency | Total Cost |");
  lines.push("| :--- | :--- | :--- | :--- | :--- | :--- |");

  for (const m of benchmark.models) {
    const s = m.report.summary;
    lines.push(
      `| \`${escapePipes(m.label)}\` | ${s.passedCases}/${s.totalCases} (${(s.passRate * 100).toFixed(1)}%) | ${s.avgScore.toFixed(3)} | ${s.p50LatencyMs.toFixed(1)}ms | ${s.p95LatencyMs.toFixed(1)}ms | $${s.totalCostUsd.toFixed(6)} |`
    );
  }

  lines.push("");
  lines.push("## Winners");
  lines.push("");
  lines.push(`- **Best Pass Rate:** \`${benchmark.winners.bestPassRate}\``);
  lines.push(`- **Highest Avg Score:** \`${benchmark.winners.bestScore}\``);
  lines.push(`- **Fastest (p50):** \`${benchmark.winners.fastestP50}\``);
  lines.push(`- **Lowest Cost:** \`${benchmark.winners.lowestCost}\``);

  const firstModel = benchmark.models[0];
  if (firstModel && firstModel.report.cases.length > 0) {
    lines.push("");
    lines.push("## Case-by-Model Matrix");
    lines.push("");
    const headerCols = ["Case ID", ...benchmark.models.map((m) => `\`${escapePipes(m.label)}\``)];
    lines.push(`| ${headerCols.join(" | ")} |`);
    lines.push(`| ${headerCols.map(() => ":---").join(" | ")} |`);

    for (const c of firstModel.report.cases) {
      const cells = benchmark.models.map((m) => {
        const match = m.report.cases.find((item) => item.id === c.id);
        if (!match) return "—";
        return `${match.passed ? "PASS" : "FAIL"} (${match.score.toFixed(2)})`;
      });
      lines.push(`| \`${escapePipes(c.id)}\` | ${cells.join(" | ")} |`);
    }
  }

  return lines.join("\n") + "\n";
}

/**
 * Formats a self-contained dark-mode HTML matrix benchmark dashboard.
 */
export function formatHtmlBenchmark(benchmark: BenchmarkReport): string {
  const maxLatency = Math.max(
    1,
    ...benchmark.models.map((m) => m.report.summary.p50LatencyMs)
  );
  const maxCost = Math.max(
    0.000001,
    ...benchmark.models.map((m) => m.report.summary.totalCostUsd)
  );

  const modelRows = benchmark.models
    .map((m) => {
      const s = m.report.summary;
      const passPct = (s.passRate * 100).toFixed(1);
      const latPct = Math.min(100, Math.round((s.p50LatencyMs / maxLatency) * 100));
      const costPct = Math.min(100, Math.round((s.totalCostUsd / maxCost) * 100));
      return `
      <tr>
        <td><code>${escapeHtml(m.label)}</code></td>
        <td><strong>${passPct}%</strong> <span class="muted">(${s.passedCases}/${s.totalCases})</span></td>
        <td>${s.avgScore.toFixed(3)}</td>
        <td>
          ${s.p50LatencyMs.toFixed(1)}ms
          <div class="bar-track"><div class="bar-fill" style="width:${latPct}%"></div></div>
        </td>
        <td>${s.p95LatencyMs.toFixed(1)}ms</td>
        <td>
          $${s.totalCostUsd.toFixed(6)}
          <div class="bar-track"><div class="bar-fill cost" style="width:${costPct}%"></div></div>
        </td>
      </tr>`;
    })
    .join("\n");

  const firstCases = benchmark.models[0]?.report.cases ?? [];
  const matrixHead = benchmark.models
    .map((m) => `<th>${escapeHtml(m.label)}</th>`)
    .join("");
  const matrixRows = firstCases
    .map((c) => {
      const tds = benchmark.models
        .map((m) => {
          const found = m.report.cases.find((x) => x.id === c.id);
          if (!found) return `<td>-</td>`;
          const cls = found.passed ? "pass" : "fail";
          return `<td><span class="pill ${cls}">${found.passed ? "PASS" : "FAIL"}</span> ${found.score.toFixed(2)}</td>`;
        })
        .join("");
      return `<tr><td><code>${escapeHtml(c.id)}</code></td><td>${escapeHtml(c.name)}</td>${tds}</tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EvalForge Benchmark — ${escapeHtml(benchmark.suiteName)}</title>
  <style>
    :root {
      --bg: #0b0f17;
      --surface: #121826;
      --border: #263147;
      --text: #e6edf7;
      --muted: #8b9bb4;
      --accent: #60a5fa;
      --pass: #22c55e;
      --pass-bg: rgba(34, 197, 94, 0.15);
      --fail: #ef4444;
      --fail-bg: rgba(239, 68, 68, 0.15);
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); }
    .container { max-width: 1120px; margin: 0 auto; padding: 28px 20px 60px; }
    h1 { margin: 0 0 6px; font-size: 1.5rem; }
    .sub { color: var(--muted); font-size: 0.875rem; margin-bottom: 22px; }
    .winners { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 22px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
    .card-label { color: var(--muted); font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.05em; }
    .card-val { margin-top: 6px; font-weight: 700; color: var(--accent); font-size: 1.05rem; }
    table { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; margin-bottom: 24px; }
    th, td { text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--border); font-size: 0.88rem; }
    th { color: var(--muted); font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; background: #0f1522; }
    .muted { color: var(--muted); }
    .bar-track { width: 100px; height: 5px; background: #1e293b; border-radius: 999px; margin-top: 4px; overflow: hidden; }
    .bar-fill { height: 100%; background: var(--accent); }
    .bar-fill.cost { background: #a78bfa; }
    .pill { font-size: 0.72rem; font-weight: 700; padding: 2px 7px; border-radius: 999px; }
    .pill.pass { color: var(--pass); background: var(--pass-bg); }
    .pill.fail { color: var(--fail); background: var(--fail-bg); }
    code { color: var(--accent); font-size: 0.84rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>EvalForge Benchmark Matrix &mdash; ${escapeHtml(benchmark.suiteName)}</h1>
    <div class="sub">Benchmark ID: ${escapeHtml(benchmark.benchmarkId)} &bull; ${escapeHtml(benchmark.timestamp)} &bull; Total Duration: ${benchmark.durationMs.toFixed(0)}ms</div>

    <div class="winners">
      <div class="card"><div class="card-label">Best Pass Rate</div><div class="card-val">${escapeHtml(benchmark.winners.bestPassRate)}</div></div>
      <div class="card"><div class="card-label">Highest Avg Score</div><div class="card-val">${escapeHtml(benchmark.winners.bestScore)}</div></div>
      <div class="card"><div class="card-label">Fastest (p50)</div><div class="card-val">${escapeHtml(benchmark.winners.fastestP50)}</div></div>
      <div class="card"><div class="card-label">Lowest Cost</div><div class="card-val">${escapeHtml(benchmark.winners.lowestCost)}</div></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>Pass Rate</th>
          <th>Avg Score</th>
          <th>p50 Latency</th>
          <th>p95 Latency</th>
          <th>Total Cost</th>
        </tr>
      </thead>
      <tbody>
        ${modelRows}
      </tbody>
    </table>

    <h2 style="font-size:1.1rem;margin:0 0 12px;">Case-by-Model Matrix</h2>
    <table>
      <thead>
        <tr>
          <th>Case ID</th>
          <th>Name</th>
          ${matrixHead}
        </tr>
      </thead>
      <tbody>
        ${matrixRows}
      </tbody>
    </table>
  </div>
</body>
</html>
`;
}
