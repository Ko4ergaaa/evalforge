import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AssertionType, EvalRunReport, EvalSuite, ProviderType } from "./types.js";

const VALID_PROVIDERS = new Set<ProviderType>(["openai", "anthropic", "mock"]);
const VALID_ASSERTIONS = new Set<AssertionType>([
  "contains",
  "not-contains",
  "exact",
  "regex",
  "json-valid",
  "json-schema",
  "latency-ms",
  "cost-usd",
  "word-count",
  "similarity",
]);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Loads and validates an EvalSuite JSON configuration file.
 */
export async function loadSuite(filePath: string): Promise<EvalSuite> {
  const resolved = path.resolve(filePath);
  const raw = await readFile(resolved, "utf-8");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Failed to parse suite JSON at "${resolved}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isRecord(parsed)) {
    throw new Error(`Invalid suite config in "${resolved}": root must be a JSON object.`);
  }

  if (typeof parsed["name"] !== "string" || parsed["name"].trim().length === 0) {
    throw new Error(`Invalid suite config in "${resolved}": "name" must be a non-empty string.`);
  }

  const provider = parsed["provider"];
  if (!isRecord(provider)) {
    throw new Error(`Invalid suite config in "${resolved}": "provider" must be an object.`);
  }

  if (typeof provider["type"] !== "string" || !VALID_PROVIDERS.has(provider["type"] as ProviderType)) {
    throw new Error(
      `Invalid provider.type in "${resolved}": expected one of ${Array.from(VALID_PROVIDERS).join(", ")}.`
    );
  }

  if (typeof provider["model"] !== "string" || provider["model"].trim().length === 0) {
    throw new Error(`Invalid provider.model in "${resolved}": must be a non-empty string.`);
  }

  const cases = parsed["cases"];
  if (!Array.isArray(cases) || cases.length === 0) {
    throw new Error(`Invalid suite config in "${resolved}": "cases" must be a non-empty array.`);
  }

  const seenIds = new Set<string>();
  const suiteHasTemplate = typeof parsed["promptTemplate"] === "string";

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    if (!isRecord(c)) {
      throw new Error(`Invalid case at index ${i}: must be an object.`);
    }
    if (typeof c["id"] !== "string" || c["id"].trim().length === 0) {
      throw new Error(`Invalid case at index ${i}: "id" must be a non-empty string.`);
    }
    if (seenIds.has(c["id"])) {
      throw new Error(`Duplicate case id "${c["id"]}" in "${resolved}".`);
    }
    seenIds.add(c["id"]);

    if (typeof c["prompt"] !== "string" && !suiteHasTemplate) {
      throw new Error(
        `Case "${c["id"]}" has no "prompt" and suite has no "promptTemplate".`
      );
    }

    if (!Array.isArray(c["assertions"]) || c["assertions"].length === 0) {
      throw new Error(`Case "${c["id"]}" must define at least one assertion.`);
    }

    for (let j = 0; j < c["assertions"].length; j++) {
      const a = c["assertions"][j];
      if (!isRecord(a) || typeof a["type"] !== "string" || !VALID_ASSERTIONS.has(a["type"] as AssertionType)) {
        throw new Error(
          `Case "${c["id"]}" assertion[${j}] has invalid type. Expected one of: ${Array.from(VALID_ASSERTIONS).join(", ")}.`
        );
      }
    }
  }

  return parsed as unknown as EvalSuite;
}

/**
 * Loads a previously saved EvalRunReport JSON file.
 */
export async function loadReport(filePath: string): Promise<EvalRunReport> {
  const resolved = path.resolve(filePath);
  const raw = await readFile(resolved, "utf-8");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Failed to parse report JSON at "${resolved}": ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isRecord(parsed) || !isRecord(parsed["summary"]) || !Array.isArray(parsed["cases"])) {
    throw new Error(`Invalid EvalRunReport format in "${resolved}".`);
  }

  return parsed as unknown as EvalRunReport;
}
