import type { EvalRunReport } from "../types.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a self-contained interactive HTML observability dashboard with zero external dependencies.
 */
export function formatHtmlReport(report: EvalRunReport): string {
  const s = report.summary;
  const passPct = (s.passRate * 100).toFixed(1);
  const maxLatency = Math.max(1, ...report.cases.map((c) => c.latencyMs));
  const uniqueTags = Array.from(new Set(report.cases.flatMap((c) => c.tags))).sort();

  const rowsHtml = report.cases
    .map((c) => {
      const statusClass = c.passed ? "pass" : "fail";
      const statusLabel = c.passed ? "PASS" : "FAIL";
      const latencyWidth = Math.min(100, Math.round((c.latencyMs / maxLatency) * 100));
      const tagsHtml = c.tags
        .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
        .join("");

      const assertionsHtml = c.error
        ? `<div class="err-box">${escapeHtml(c.error)}</div>`
        : c.assertions
            .map(
              (a) =>
                `<li class="${a.passed ? "a-pass" : "a-fail"}"><strong>${escapeHtml(a.type)}</strong>: ${escapeHtml(a.message)} <span class="muted">(score: ${a.score.toFixed(2)})</span></li>`
            )
            .join("");

      return `
      <div class="case-card" data-status="${statusClass}" data-tags="${escapeHtml(c.tags.join(","))}" data-search="${escapeHtml((c.id + " " + c.name + " " + c.output).toLowerCase())}">
        <div class="case-header" onclick="this.parentElement.classList.toggle('open')">
          <div class="case-left">
            <span class="badge ${statusClass}">${statusLabel}</span>
            <span class="case-id">${escapeHtml(c.id)}</span>
            <span class="case-name">${escapeHtml(c.name)}</span>
            <span class="tags-wrap">${tagsHtml}</span>
          </div>
          <div class="case-right">
            <span class="metric">Score <strong>${c.score.toFixed(2)}</strong></span>
            <span class="metric latency-cell">
              <span>${c.latencyMs.toFixed(1)}ms</span>
              <span class="bar-track"><span class="bar-fill" style="width:${latencyWidth}%"></span></span>
            </span>
            <span class="metric">$${c.costUsd.toFixed(6)}</span>
            <span class="chevron">&#9662;</span>
          </div>
        </div>
        <div class="case-body">
          <div class="grid-2">
            <div>
              <h4>Rendered Prompt</h4>
              <pre>${escapeHtml(c.renderedPrompt)}</pre>
            </div>
            <div>
              <h4>Model Output</h4>
              <pre>${escapeHtml(c.output || "(empty)")}</pre>
            </div>
          </div>
          <h4>Assertions</h4>
          ${c.error ? assertionsHtml : `<ul class="assertion-list">${assertionsHtml}</ul>`}
        </div>
      </div>`;
    })
    .join("\n");

  const tagOptions = uniqueTags
    .map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EvalForge Report — ${escapeHtml(report.suiteName)}</title>
  <style>
    :root {
      --bg: #0b0f17;
      --surface: #121826;
      --surface-2: #1a2234;
      --border: #263147;
      --text: #e6edf7;
      --muted: #8b9bb4;
      --accent: #60a5fa;
      --pass: #22c55e;
      --pass-bg: rgba(34, 197, 94, 0.14);
      --fail: #ef4444;
      --fail-bg: rgba(239, 68, 68, 0.14);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 28px 20px 60px; }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      margin-bottom: 24px;
      border-bottom: 1px solid var(--border);
      padding-bottom: 16px;
    }
    h1 { margin: 0; font-size: 1.5rem; font-weight: 700; }
    .sub { color: var(--muted); font-size: 0.875rem; margin-top: 4px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .kpi-label { color: var(--muted); font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; }
    .kpi-value { font-size: 1.45rem; font-weight: 700; margin-top: 4px; }
    .kpi-foot { color: var(--muted); font-size: 0.8rem; margin-top: 4px; }
    .progress-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 20px;
    }
    .progress-bar {
      height: 10px;
      background: var(--fail-bg);
      border-radius: 999px;
      overflow: hidden;
      margin-top: 8px;
    }
    .progress-fill { height: 100%; background: var(--pass); }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 16px;
    }
    input, select {
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 0.875rem;
    }
    input { flex: 1; min-width: 220px; }
    .case-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 10px;
      overflow: hidden;
    }
    .case-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      cursor: pointer;
    }
    .case-header:hover { background: var(--surface-2); }
    .case-left, .case-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .badge {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 999px;
      letter-spacing: 0.04em;
    }
    .badge.pass { color: var(--pass); background: var(--pass-bg); }
    .badge.fail { color: var(--fail); background: var(--fail-bg); }
    .case-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82rem; color: var(--accent); }
    .case-name { font-weight: 600; font-size: 0.94rem; }
    .tag {
      font-size: 0.72rem;
      color: var(--muted);
      background: var(--surface-2);
      border: 1px solid var(--border);
      padding: 2px 7px;
      border-radius: 6px;
      margin-right: 4px;
    }
    .metric { font-size: 0.82rem; color: var(--muted); }
    .metric strong { color: var(--text); }
    .latency-cell { display: inline-flex; align-items: center; gap: 6px; }
    .bar-track { width: 54px; height: 6px; background: var(--surface-2); border-radius: 999px; overflow: hidden; display: inline-block; }
    .bar-fill { display: block; height: 100%; background: var(--accent); }
    .chevron { color: var(--muted); font-size: 0.8rem; }
    .case-body { display: none; border-top: 1px solid var(--border); padding: 16px; background: #0e1420; }
    .case-card.open .case-body { display: block; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    h4 { margin: 10px 0 6px; font-size: 0.82rem; text-transform: uppercase; color: var(--muted); letter-spacing: 0.04em; }
    pre {
      margin: 0;
      padding: 10px 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 0.82rem;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .assertion-list { margin: 6px 0 0; padding-left: 18px; font-size: 0.86rem; }
    .a-pass { color: #86efac; }
    .a-fail { color: #fca5a5; }
    .muted { color: var(--muted); }
    .err-box { padding: 10px; border-radius: 8px; background: var(--fail-bg); color: #fca5a5; font-size: 0.86rem; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>EvalForge &mdash; ${escapeHtml(report.suiteName)}</h1>
        <div class="sub">Provider: ${escapeHtml(report.provider.type)}/${escapeHtml(report.provider.model)} &bull; Run ID: ${escapeHtml(report.runId)} &bull; ${escapeHtml(report.timestamp)}</div>
      </div>
      <div class="sub">Total wall time: ${report.durationMs.toFixed(0)} ms</div>
    </header>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Pass Rate</div>
        <div class="kpi-value">${passPct}%</div>
        <div class="kpi-foot">${s.passedCases} passed / ${s.failedCases} failed</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Average Score</div>
        <div class="kpi-value">${s.avgScore.toFixed(3)}</div>
        <div class="kpi-foot">${s.totalCases} total cases</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Latency (p50 / p95)</div>
        <div class="kpi-value">${s.p50LatencyMs.toFixed(1)}ms</div>
        <div class="kpi-foot">p95: ${s.p95LatencyMs.toFixed(1)}ms &bull; avg: ${s.avgLatencyMs.toFixed(1)}ms</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Estimated Cost</div>
        <div class="kpi-value">$${s.totalCostUsd.toFixed(6)}</div>
        <div class="kpi-foot">${s.totalPromptTokens + s.totalCompletionTokens} tokens (${s.totalPromptTokens} in / ${s.totalCompletionTokens} out)</div>
      </div>
    </div>

    <div class="progress-wrap">
      <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
        <span>Suite Pass Distribution</span>
        <span>${s.passedCases} / ${s.totalCases}</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${passPct}%"></div></div>
    </div>

    <div class="controls">
      <input id="searchInput" type="search" placeholder="Filter by case ID, name, or output..." oninput="filterCases()" />
      <select id="statusFilter" onchange="filterCases()">
        <option value="all">All Statuses</option>
        <option value="pass">Passed Only</option>
        <option value="fail">Failed Only</option>
      </select>
      <select id="tagFilter" onchange="filterCases()">
        <option value="all">All Tags</option>
        ${tagOptions}
      </select>
    </div>

    <div id="casesContainer">
      ${rowsHtml}
    </div>
  </div>

  <script>
    function filterCases() {
      var q = document.getElementById('searchInput').value.trim().toLowerCase();
      var st = document.getElementById('statusFilter').value;
      var tag = document.getElementById('tagFilter').value;
      var cards = document.querySelectorAll('.case-card');
      cards.forEach(function (el) {
        var matchesSearch = !q || el.dataset.search.indexOf(q) !== -1;
        var matchesStatus = st === 'all' || el.dataset.status === st;
        var tags = el.dataset.tags ? el.dataset.tags.split(',') : [];
        var matchesTag = tag === 'all' || tags.indexOf(tag) !== -1;
        el.style.display = (matchesSearch && matchesStatus && matchesTag) ? '' : 'none';
      });
    }
  </script>
</body>
</html>
`;
}
