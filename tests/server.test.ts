import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runSuite } from "../src/runner.js";
import { startDashboardServer, type DashboardServerHandle } from "../src/server.js";

const handles: DashboardServerHandle[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (handles.length > 0) {
    const h = handles.pop();
    if (h) await h.close();
  }
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await rm(d, { recursive: true, force: true });
  }
});

describe("dashboard server", () => {
  it("serves SPA, report list, single report, diff API, and blocks path traversal", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "evalforge-srv-"));
    tempDirs.push(dir);

    const report = await runSuite({
      name: "srv-suite",
      provider: { type: "mock", model: "mock-fast", simulatedLatencyMs: 2 },
      cases: [
        {
          id: "c1",
          prompt: "hello",
          assertions: [{ type: "contains", value: "Mock response" }],
        },
      ],
    });

    await writeFile(path.join(dir, "run-1.json"), JSON.stringify(report), "utf-8");
    await writeFile(path.join(dir, "run-2.json"), JSON.stringify(report), "utf-8");

    const srv = await startDashboardServer({ reportsDir: dir, port: 0 });
    handles.push(srv);

    const health = await fetch(`${srv.url}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", version: "0.2.0" });

    const html = await fetch(`${srv.url}/`);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain("EvalForge Observability Dashboard");

    const list = await (await fetch(`${srv.url}/api/reports`)).json();
    expect(list).toHaveLength(2);

    const single = await fetch(`${srv.url}/api/reports/run-1.json`);
    expect(single.status).toBe(200);

    const traversal = await fetch(`${srv.url}/api/reports/..%2Fpackage.json`);
    expect(traversal.status).toBe(400);

    const diffRes = await fetch(`${srv.url}/api/diff?base=run-1.json&curr=run-2.json`);
    expect(diffRes.status).toBe(200);
    const diffJson = (await diffRes.json()) as { hasRegression: boolean };
    expect(diffJson.hasRegression).toBe(false);
  });
});
