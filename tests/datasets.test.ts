import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadDatasetCases, parseCsv } from "../src/datasets.js";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await rm(d, { recursive: true, force: true });
  }
});

describe("datasets", () => {
  it("parses RFC-4180 CSV with quoted commas, escaped quotes, and preserved quoted whitespace", () => {
    const csv = [
      'id,name,tags,question,expected',
      'c1,"Quoted, Name","auth;rag","What is ""JWT""?","  padded  "',
      'c2,Plain,core,Simple question,answer',
    ].join("\n");

    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.["name"]).toBe("Quoted, Name");
    expect(rows[0]?.["question"]).toBe('What is "JWT"?');
    expect(rows[0]?.["expected"]).toBe("  padded  ");
    expect(rows[1]?.["id"]).toBe("c2");
  });

  it("throws on unclosed CSV quotes", () => {
    expect(() => parseCsv('id,name\nc1,"unclosed')).toThrow("unclosed quoted field");
  });

  it("loads CSV and JSONL dataset cases with default tags and assertions", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "evalforge-ds-"));
    tempDirs.push(dir);

    const csvPath = path.join(dir, "cases.csv");
    await writeFile(
      csvPath,
      'id,tags,topic,expected,systemPrompt\ncsv-1,"api|v2",Rate Limits,429,Be brief\n',
      "utf-8"
    );

    const csvCases = await loadDatasetCases(
      { path: "cases.csv", defaultTags: ["imported"] },
      dir
    );
    expect(csvCases).toHaveLength(1);
    expect(csvCases[0]?.tags).toEqual(["imported", "api", "v2"]);
    expect(csvCases[0]?.systemPrompt).toBe("Be brief");
    expect(csvCases[0]?.assertions[0]).toEqual({ type: "contains", value: "429" });

    const jsonlPath = path.join(dir, "cases.jsonl");
    await writeFile(
      jsonlPath,
      '{"id":"j1","topic":"Billing","assertions":[{"type":"contains","value":"invoice"}]}\n',
      "utf-8"
    );

    const jsonlCases = await loadDatasetCases({ path: "cases.jsonl" }, dir);
    expect(jsonlCases).toHaveLength(1);
    expect(jsonlCases[0]?.variables?.["topic"]).toBe("Billing");
  });
});
