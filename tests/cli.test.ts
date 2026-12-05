import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("CLI integration", () => {
  it("supports init, list, run (--format all), and diff end-to-end", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "evalforge-cli-"));
    tempDirs.push(tmp);

    const suitePath = path.join(tmp, "evalforge.json");
    const outDir = path.join(tmp, "out");

    const initCode = await runCli(["init", suitePath]);
    expect(initCode).toBe(0);

    const listCode = await runCli(["list", suitePath]);
    expect(listCode).toBe(0);

    const runCode = await runCli([
      "run",
      suitePath,
      "--format",
      "all",
      "--output-dir",
      outDir,
    ]);
    expect(runCode).toBe(0);

    const jsonReport = path.join(outDir, "report.json");
    const mdReport = path.join(outDir, "report.md");
    const htmlReport = path.join(outDir, "report.html");
    const junitReport = path.join(outDir, "junit.xml");

    const [jsonContent, mdContent, htmlContent, junitContent] = await Promise.all([
      readFile(jsonReport, "utf-8"),
      readFile(mdReport, "utf-8"),
      readFile(htmlReport, "utf-8"),
      readFile(junitReport, "utf-8"),
    ]);

    expect(JSON.parse(jsonContent).summary.passedCases).toBe(2);
    expect(mdContent).toContain("starter-llm-eval");
    expect(htmlContent).toContain("starter-llm-eval");
    expect(junitContent).toContain("<testsuites");

    const diffCode = await runCli(["diff", jsonReport, jsonReport]);
    expect(diffCode).toBe(0);

    const benchDir = path.join(tmp, "bench");
    const benchCode = await runCli([
      "bench",
      suitePath,
      "--models",
      "mock-fast,mock-smart",
      "--format",
      "all",
      "--output-dir",
      benchDir,
    ]);
    expect(benchCode).toBe(0);
    const benchJson = JSON.parse(
      await readFile(path.join(benchDir, "benchmark.json"), "utf-8")
    );
    expect(benchJson.models).toHaveLength(2);
  });

  it("returns non-zero exit code for missing arguments or unknown commands", async () => {
    expect(await runCli(["unknown-cmd"])).toBe(2);
    expect(await runCli(["run"])).toBe(2);
    expect(await runCli(["--help"])).toBe(0);
    expect(await runCli(["--version"])).toBe(0);
  });
});
