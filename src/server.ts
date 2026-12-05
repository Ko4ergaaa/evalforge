import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { compareRuns } from "./diff.js";
import type { EvalRunReport } from "./types.js";

export interface DashboardServerOptions {
  reportsDir: string;
  port?: number;
  host?: string;
}

export interface DashboardServerHandle {
  server: Server;
  port: number;
  url: string;
  close: () => Promise<void>;
}

interface ReportListEntry {
  file: string;
  runId: string;
  timestamp: string;
  suiteName: string;
  provider: string;
  totalCases: number;
  passedCases: number;
  passRate: number;
  avgScore: number;
  p50LatencyMs: number;
  totalCostUsd: number;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function isValidReport(data: unknown): data is EvalRunReport {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj["runId"] === "string" &&
    typeof obj["suiteName"] === "string" &&
    typeof obj["timestamp"] === "string" &&
    typeof obj["summary"] === "object" &&
    obj["summary"] !== null &&
    Array.isArray(obj["cases"])
  );
}

function resolveSafeReportPath(reportsDir: string, rawName: string): string | null {
  const decoded = decodeURIComponent(rawName);
  const base = path.basename(decoded);
  if (
    !base ||
    base !== decoded ||
    !base.endsWith(".json") ||
    base.includes("..") ||
    base.includes("/") ||
    base.includes("\\")
  ) {
    return null;
  }
  const full = path.resolve(reportsDir, base);
  const root = path.resolve(reportsDir);
  if (!full.startsWith(root + path.sep)) {
    return null;
  }
  return full;
}

async function listValidReports(reportsDir: string): Promise<ReportListEntry[]> {
  let entries: string[];
  try {
    entries = await readdir(reportsDir);
  } catch {
    return [];
  }

  const jsonFiles = entries.filter((f) => f.endsWith(".json"));
  const list: ReportListEntry[] = [];

  for (const file of jsonFiles) {
    try {
      const raw = await readFile(path.join(reportsDir, file), "utf-8");
      const parsed: unknown = JSON.parse(raw);
      if (!isValidReport(parsed)) continue;
      list.push({
        file,
        runId: parsed.runId,
        timestamp: parsed.timestamp,
        suiteName: parsed.suiteName,
        provider: `${parsed.provider.type}/${parsed.provider.model}`,
        totalCases: parsed.summary.totalCases,
        passedCases: parsed.summary.passedCases,
        passRate: parsed.summary.passRate,
        avgScore: parsed.summary.avgScore,
        p50LatencyMs: parsed.summary.p50LatencyMs,
        totalCostUsd: parsed.summary.totalCostUsd,
      });
    } catch {
      // Skip unreadable or non-report JSON files
    }
  }

  return list.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EvalForge Observability Dashboard</title>
  <style>
    :root {
      --bg: #0b0f17;
      --surface: #121826;
      --surface-2: #192235;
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
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 26px 20px 64px; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 14px; margin-bottom: 22px; flex-wrap: wrap; gap: 10px; }
    h1 { margin: 0; font-size: 1.4rem; }
    .muted { color: var(--muted); font-size: 0.86rem; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 20px; }
    .kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
    .kpi-label { font-size: 0.74rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
    .kpi-val { font-size: 1.4rem; font-weight: 700; margin-top: 4px; }
    .panel { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; margin-bottom: 18px; }
    .panel h2 { margin: 0 0 12px; font-size: 1rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); font-size: 0.86rem; }
    th { color: var(--muted); font-size: 0.76rem; text-transform: uppercase; }
    tr.clickable:hover { background: var(--surface-2); cursor: pointer; }
    .pill { font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
    .pill.pass { color: var(--pass); background: var(--pass-bg); }
    .pill.fail { color: var(--fail); background: var(--fail-bg); }
    .controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; }
    select, button { background: var(--surface-2); border: 1px solid var(--border); color: var(--text); padding: 7px 12px; border-radius: 8px; font-size: 0.86rem; cursor: pointer; }
    button:hover { border-color: var(--accent); }
    pre { background: #0d131f; border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-size: 0.8rem; white-space: pre-wrap; word-break: break-word; }
    code { color: var(--accent); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>EvalForge Observability Dashboard</h1>
        <div class="muted">Local run history, case telemetry &amp; regression diff inspector</div>
      </div>
      <button onclick="loadReports()">Refresh</button>
    </header>

    <div class="kpis" id="kpis"></div>

    <div class="panel">
      <h2>Run History</h2>
      <table>
        <thead>
          <tr><th>File</th><th>Suite</th><th>Provider</th><th>Pass Rate</th><th>Avg Score</th><th>p50</th><th>Cost</th></tr>
        </thead>
        <tbody id="runsBody"></tbody>
      </table>
    </div>

    <div class="panel">
      <h2>Compare Two Runs (Regression Diff)</h2>
      <div class="controls">
        <label class="muted">Baseline:</label>
        <select id="baseSelect"></select>
        <label class="muted">Current:</label>
        <select id="currSelect"></select>
        <button onclick="runDiff()">Compare</button>
      </div>
      <div id="diffOut" class="muted">Select two runs to compare.</div>
    </div>

    <div class="panel" id="inspectorPanel" style="display:none;">
      <h2 id="inspectorTitle">Report Inspector</h2>
      <div id="inspectorBody"></div>
    </div>
  </div>

  <script>
    function esc(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }
    async function loadReports() {
      const res = await fetch('/api/reports');
      const reports = await res.json();
      const kpis = document.getElementById('kpis');
      const body = document.getElementById('runsBody');
      const baseSel = document.getElementById('baseSelect');
      const currSel = document.getElementById('currSelect');

      if (!reports.length) {
        kpis.innerHTML = '<div class="kpi"><div class="kpi-label">Reports Found</div><div class="kpi-val">0</div></div>';
        body.innerHTML = '<tr><td colspan="7" class="muted">No EvalForge JSON reports found in directory.</td></tr>';
        baseSel.innerHTML = '';
        currSel.innerHTML = '';
        return;
      }

      const latest = reports[0];
      kpis.innerHTML = [
        ['Saved Runs', reports.length],
        ['Latest Pass Rate', (latest.passRate * 100).toFixed(1) + '%'],
        ['Latest p50 Latency', latest.p50LatencyMs.toFixed(1) + 'ms'],
        ['Latest Total Cost', '$' + latest.totalCostUsd.toFixed(6)]
      ].map(([l,v]) => '<div class="kpi"><div class="kpi-label">' + esc(l) + '</div><div class="kpi-val">' + esc(v) + '</div></div>').join('');

      body.innerHTML = reports.map(r => (
        '<tr class="clickable" onclick="inspectReport(\'' + esc(r.file) + '\')">' +
        '<td><code>' + esc(r.file) + '</code></td>' +
        '<td>' + esc(r.suiteName) + '</td>' +
        '<td>' + esc(r.provider) + '</td>' +
        '<td><span class="pill ' + (r.passedCases === r.totalCases ? 'pass' : 'fail') + '">' + r.passedCases + '/' + r.totalCases + ' (' + (r.passRate * 100).toFixed(0) + '%)</span></td>' +
        '<td>' + r.avgScore.toFixed(3) + '</td>' +
        '<td>' + r.p50LatencyMs.toFixed(1) + 'ms</td>' +
        '<td>$' + r.totalCostUsd.toFixed(6) + '</td>' +
        '</tr>'
      )).join('');

      const opts = reports.map(r => '<option value="' + esc(r.file) + '">' + esc(r.file + ' (' + r.suiteName + ')') + '</option>').join('');
      baseSel.innerHTML = opts;
      currSel.innerHTML = opts;
      if (reports.length > 1) baseSel.selectedIndex = 1;
    }

    async function inspectReport(file) {
      const res = await fetch('/api/reports/' + encodeURIComponent(file));
      const data = await res.json();
      document.getElementById('inspectorPanel').style.display = 'block';
      document.getElementById('inspectorTitle').textContent = 'Report Inspector — ' + file;
      document.getElementById('inspectorBody').innerHTML = data.cases.map(c => (
        '<div style="border-top:1px solid var(--border);padding:10px 0;">' +
        '<div><span class="pill ' + (c.passed ? 'pass' : 'fail') + '">' + (c.passed ? 'PASS' : 'FAIL') + '</span> <strong>' + esc(c.id) + '</strong> — ' + esc(c.name) + ' <span class="muted">(' + c.latencyMs.toFixed(1) + 'ms, score ' + c.score.toFixed(2) + ')</span></div>' +
        '<pre>' + esc(c.output || '(empty)') + '</pre>' +
        '</div>'
      )).join('');
    }

    async function runDiff() {
      const b = document.getElementById('baseSelect').value;
      const c = document.getElementById('currSelect').value;
      if (!b || !c) return;
      const res = await fetch('/api/diff?base=' + encodeURIComponent(b) + '&curr=' + encodeURIComponent(c));
      const d = await res.json();
      document.getElementById('diffOut').innerHTML =
        '<div>Status: <span class="pill ' + (d.hasRegression ? 'fail' : 'pass') + '">' + (d.hasRegression ? 'REGRESSION' : 'NO REGRESSIONS') + '</span>' +
        ' | Pass Rate Delta: <strong>' + (d.passRateDelta * 100).toFixed(2) + '%</strong>' +
        ' | Avg Score Delta: <strong>' + d.avgScoreDelta.toFixed(4) + '</strong>' +
        ' | Latency Delta: <strong>' + d.avgLatencyDeltaMs.toFixed(1) + 'ms</strong></div>';
    }

    loadReports();
  </script>
</body>
</html>
`;

/**
 * Starts a local zero-dependency HTTP server for exploring EvalForge reports and regression diffs.
 */
export async function startDashboardServer(
  options: DashboardServerOptions
): Promise<DashboardServerHandle> {
  const reportsDir = path.resolve(options.reportsDir);
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 4173;

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const reqUrl = new URL(req.url ?? "/", `http://${host}`);
    const pathname = reqUrl.pathname;

    if (req.method !== "GET") {
      sendJson(res, 405, { error: "Method not allowed" });
      return;
    }

    if (pathname === "/api/health") {
      sendJson(res, 200, { status: "ok", version: "0.2.0" });
      return;
    }

    if (pathname === "/api/reports") {
      const list = await listValidReports(reportsDir);
      sendJson(res, 200, list);
      return;
    }

    if (pathname.startsWith("/api/reports/")) {
      const name = pathname.slice("/api/reports/".length);
      const safePath = resolveSafeReportPath(reportsDir, name);
      if (!safePath) {
        sendJson(res, 400, { error: "Invalid report filename" });
        return;
      }
      try {
        const raw = await readFile(safePath, "utf-8");
        const parsed: unknown = JSON.parse(raw);
        if (!isValidReport(parsed)) {
          sendJson(res, 404, { error: "File is not a valid EvalRunReport" });
          return;
        }
        sendJson(res, 200, parsed);
      } catch {
        sendJson(res, 404, { error: "Report not found" });
      }
      return;
    }

    if (pathname === "/api/diff") {
      const baseName = reqUrl.searchParams.get("base") ?? "";
      const currName = reqUrl.searchParams.get("curr") ?? "";
      const basePath = resolveSafeReportPath(reportsDir, baseName);
      const currPath = resolveSafeReportPath(reportsDir, currName);
      if (!basePath || !currPath) {
        sendJson(res, 400, { error: "Invalid base or curr report filename" });
        return;
      }
      try {
        const [baseRaw, currRaw] = await Promise.all([
          readFile(basePath, "utf-8"),
          readFile(currPath, "utf-8"),
        ]);
        const baseParsed: unknown = JSON.parse(baseRaw);
        const currParsed: unknown = JSON.parse(currRaw);
        if (!isValidReport(baseParsed) || !isValidReport(currParsed)) {
          sendJson(res, 400, { error: "Target files are not valid EvalRunReport JSON" });
          return;
        }
        sendJson(res, 200, compareRuns(baseParsed, currParsed));
      } catch {
        sendJson(res, 404, { error: "Report file(s) not found" });
      }
      return;
    }

    if (pathname === "/" || pathname === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(DASHBOARD_HTML);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  };

  const server = createServer((req, res) => {
    void handler(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    port: actualPort,
    url,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
