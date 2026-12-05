import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Assertion, DatasetConfig, EvalCase } from "./types.js";

/**
 * Parses RFC-4180 CSV content into an array of header-keyed row records.
 * Handles quoted fields, embedded commas/newlines, and escaped `""` quotes.
 * Preserves whitespace inside quoted fields and throws on unclosed quotes.
 */
export function parseCsv(content: string): Array<Record<string, string>> {
  const rows: Array<Array<{ value: string; quoted: boolean }>> = [];
  let currentRow: Array<{ value: string; quoted: boolean }> = [];
  let currentField = "";
  let fieldWasQuoted = false;
  let inQuotes = false;

  const normalized = content.replace(/^\uFEFF/, "");

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0 && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
    } else if (ch === ",") {
      currentRow.push({ value: currentField, quoted: fieldWasQuoted });
      currentField = "";
      fieldWasQuoted = false;
    } else if (ch === "\r" && next === "\n") {
      currentRow.push({ value: currentField, quoted: fieldWasQuoted });
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      fieldWasQuoted = false;
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push({ value: currentField, quoted: fieldWasQuoted });
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      fieldWasQuoted = false;
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Invalid CSV: unclosed quoted field at end of input.");
  }

  if (currentField.length > 0 || currentRow.length > 0 || fieldWasQuoted) {
    currentRow.push({ value: currentField, quoted: fieldWasQuoted });
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.value.trim().length > 0));
  const headerRow = nonEmptyRows[0];
  if (!headerRow || headerRow.length === 0) {
    return [];
  }

  const headers = headerRow.map((h) => h.value.trim());
  const records: Array<Record<string, string>> = [];

  for (let i = 1; i < nonEmptyRows.length; i++) {
    const row = nonEmptyRows[i];
    if (!row) continue;
    const record: Record<string, string> = {};
    for (let col = 0; col < headers.length; col++) {
      const key = headers[col];
      if (!key) continue;
      const cell = row[col];
      record[key] = cell ? (cell.quoted ? cell.value : cell.value.trim()) : "";
    }
    records.push(record);
  }

  return records;
}

function cloneAssertions(assertions: Assertion[] | undefined): Assertion[] {
  return (assertions ?? []).map((a) => ({ ...a }));
}

function splitTags(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[;|]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Loads EvalCase entries from a JSONL or CSV dataset file.
 */
export async function loadDatasetCases(
  dataset: DatasetConfig,
  baseDir: string
): Promise<EvalCase[]> {
  const resolved = path.resolve(baseDir, dataset.path);
  const raw = await readFile(resolved, "utf-8");

  const ext = path.extname(resolved).toLowerCase();
  const format = dataset.format ?? (ext === ".csv" ? "csv" : "jsonl");
  if (format !== "csv" && format !== "jsonl") {
    throw new Error(
      `Unsupported dataset format "${String(format)}" for "${resolved}". Expected "jsonl" or "csv".`
    );
  }

  const defaultTags = dataset.defaultTags ?? [];

  if (format === "csv") {
    const records = parseCsv(raw);
    return records.map((row, idx) => {
      const id = row["id"] && row["id"].length > 0 ? row["id"] : `row-${idx + 1}`;
      const name = row["name"] && row["name"].length > 0 ? row["name"] : id;
      const tags = Array.from(new Set([...defaultTags, ...splitTags(row["tags"])]));

      const reserved = new Set(["id", "name", "tags", "prompt", "expected", "systemPrompt"]);
      const variables: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(row)) {
        if (!reserved.has(k)) {
          variables[k] = v;
        }
      }
      if (row["expected"] !== undefined && row["expected"].length > 0) {
        variables["expected"] = row["expected"];
      }

      const assertions = cloneAssertions(dataset.defaultAssertions);
      if (assertions.length === 0 && row["expected"] && row["expected"].length > 0) {
        assertions.push({ type: "contains", value: row["expected"] });
      }

      const evalCase: EvalCase = {
        id,
        name,
        tags,
        variables,
        assertions,
      };
      if (row["prompt"] && row["prompt"].length > 0) {
        evalCase.prompt = row["prompt"];
      }
      if (row["systemPrompt"] && row["systemPrompt"].length > 0) {
        evalCase.systemPrompt = row["systemPrompt"];
      }
      return evalCase;
    });
  }

  // JSONL format
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const cases: EvalCase[] = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!line) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      throw new Error(
        `Invalid JSONL at ${resolved}:${idx + 1}: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (!isRecord(parsed)) {
      throw new Error(`Invalid JSONL row at ${resolved}:${idx + 1}: expected JSON object.`);
    }

    const id =
      typeof parsed["id"] === "string" && parsed["id"].trim().length > 0
        ? parsed["id"].trim()
        : `row-${idx + 1}`;
    const name =
      typeof parsed["name"] === "string" && parsed["name"].trim().length > 0
        ? parsed["name"].trim()
        : id;

    const rowTags = Array.isArray(parsed["tags"])
      ? parsed["tags"].filter((t): t is string => typeof t === "string")
      : [];
    const tags = Array.from(new Set([...defaultTags, ...rowTags]));

    const variables: Record<string, string | number | boolean> = {};
    if (isRecord(parsed["variables"])) {
      for (const [k, v] of Object.entries(parsed["variables"])) {
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
          variables[k] = v;
        }
      }
    } else {
      const reserved = new Set(["id", "name", "prompt", "tags", "assertions", "systemPrompt"]);
      for (const [k, v] of Object.entries(parsed)) {
        if (!reserved.has(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) {
          variables[k] = v;
        }
      }
    }

    const rowAssertions = Array.isArray(parsed["assertions"])
      ? (parsed["assertions"] as Assertion[])
      : cloneAssertions(dataset.defaultAssertions);

    const evalCase: EvalCase = {
      id,
      name,
      tags,
      variables,
      assertions: rowAssertions,
    };

    if (typeof parsed["prompt"] === "string" && parsed["prompt"].length > 0) {
      evalCase.prompt = parsed["prompt"];
    }
    if (typeof parsed["systemPrompt"] === "string" && parsed["systemPrompt"].length > 0) {
      evalCase.systemPrompt = parsed["systemPrompt"];
    }

    cases.push(evalCase);
  }

  return cases;
}
