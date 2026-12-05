import type { LLMProvider } from "../providers/base.js";
import type {
  Assertion,
  AssertionResult,
  JsonFieldType,
  ProviderResponse,
} from "../types.js";
import { evaluateLlmRubric } from "./llm-judge.js";

/**
 * Strips Markdown JSON code fences (even if surrounded by brief prose) before JSON.parse.
 */
export function extractJsonCandidate(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```/i);
  if (fenceMatch && fenceMatch[1] !== undefined) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function getJsonValueType(value: unknown): JsonFieldType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean" || t === "object") {
    return t;
  }
  return "object";
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

/**
 * Computes cosine similarity over term-frequency vectors of two texts.
 */
export function computeTokenSimilarity(a: string, b: string): number {
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);

  if (tokensA.length === 0 && tokensB.length === 0) return 1;
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();

  for (const t of tokensA) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) ?? 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, countA] of freqA.entries()) {
    normA += countA * countA;
    const countB = freqB.get(term);
    if (countB !== undefined) {
      dot += countA * countB;
    }
  }

  for (const countB of freqB.values()) {
    normB += countB * countB;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Evaluates a single assertion against a normalized ProviderResponse.
 */
export function evaluateAssertion(
  assertion: Assertion,
  response: ProviderResponse
): AssertionResult {
  const output = response.output;

  switch (assertion.type) {
    case "contains": {
      if (assertion.value === undefined) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Assertion "contains" requires a "value" parameter.`,
        };
      }
      const needle = String(assertion.value);
      const caseSensitive = assertion.caseSensitive ?? false;
      const haystack = caseSensitive ? output : output.toLowerCase();
      const target = caseSensitive ? needle : needle.toLowerCase();
      const passed = haystack.includes(target);
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed
          ? `Output contains "${needle}"`
          : `Expected output to contain "${needle}"`,
        expected: needle,
        actual: output.slice(0, 160),
      };
    }

    case "not-contains": {
      if (assertion.value === undefined) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Assertion "not-contains" requires a "value" parameter.`,
        };
      }
      const needle = String(assertion.value);
      const caseSensitive = assertion.caseSensitive ?? false;
      const haystack = caseSensitive ? output : output.toLowerCase();
      const target = caseSensitive ? needle : needle.toLowerCase();
      const passed = !haystack.includes(target);
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed
          ? `Output excludes "${needle}"`
          : `Expected output NOT to contain "${needle}"`,
        expected: `not "${needle}"`,
        actual: output.slice(0, 160),
      };
    }

    case "exact": {
      const expected = String(assertion.value ?? "");
      const caseSensitive = assertion.caseSensitive ?? true;
      const a = caseSensitive ? output.trim() : output.trim().toLowerCase();
      const b = caseSensitive ? expected.trim() : expected.trim().toLowerCase();
      const passed = a === b;
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed ? "Output matches exact expectation" : "Output does not match exact value",
        expected,
        actual: output.trim().slice(0, 160),
      };
    }

    case "regex": {
      if (assertion.value === undefined) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Assertion "regex" requires a "value" pattern.`,
        };
      }
      const pattern = String(assertion.value);
      const flags = assertion.caseSensitive ? "" : "i";
      try {
        const regex = new RegExp(pattern, flags);
        const passed = regex.test(output);
        return {
          type: assertion.type,
          passed,
          score: passed ? 1 : 0,
          message: passed
            ? `Output matched regex /${pattern}/${flags}`
            : `Output did not match regex /${pattern}/${flags}`,
          expected: `/${pattern}/${flags}`,
          actual: output.slice(0, 160),
        };
      } catch (err) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Invalid regex "${pattern}": ${err instanceof Error ? err.message : String(err)}`,
          expected: pattern,
        };
      }
    }

    case "json-valid": {
      const candidate = extractJsonCandidate(output);
      try {
        JSON.parse(candidate);
        return {
          type: assertion.type,
          passed: true,
          score: 1,
          message: "Output is valid JSON",
        };
      } catch (err) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
          actual: output.slice(0, 160),
        };
      }
    }

    case "json-schema": {
      const candidate = extractJsonCandidate(output);
      let parsed: unknown;
      try {
        parsed = JSON.parse(candidate);
      } catch (err) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Invalid JSON for schema validation: ${err instanceof Error ? err.message : String(err)}`,
          actual: output.slice(0, 160),
        };
      }

      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: "Expected JSON root to be an object",
          actual: getJsonValueType(parsed),
        };
      }

      const obj = parsed as Record<string, unknown>;
      const errors: string[] = [];
      const schema = assertion.schema ?? {};

      for (const reqKey of schema.required ?? []) {
        if (!Object.prototype.hasOwnProperty.call(obj, reqKey) || obj[reqKey] === undefined) {
          errors.push(`missing required field "${reqKey}"`);
        }
      }

      for (const [propKey, expectedType] of Object.entries(schema.properties ?? {})) {
        if (Object.prototype.hasOwnProperty.call(obj, propKey)) {
          const actualType = getJsonValueType(obj[propKey]);
          if (actualType !== expectedType) {
            errors.push(`field "${propKey}" expected ${expectedType}, got ${actualType}`);
          }
        }
      }

      const passed = errors.length === 0;
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed
          ? "Output satisfies JSON schema"
          : `JSON schema validation failed: ${errors.join("; ")}`,
      };
    }

    case "latency-ms": {
      const maxLatency = Number(assertion.value ?? 5000);
      if (!Number.isFinite(maxLatency) || maxLatency < 0) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Invalid latency-ms threshold: ${String(assertion.value)}`,
        };
      }
      const passed = response.latencyMs <= maxLatency;
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : Math.max(0, maxLatency / Math.max(response.latencyMs, 1)),
        message: passed
          ? `Latency ${response.latencyMs.toFixed(1)}ms <= ${maxLatency}ms`
          : `Latency ${response.latencyMs.toFixed(1)}ms exceeded budget ${maxLatency}ms`,
        expected: `<= ${maxLatency}ms`,
        actual: `${response.latencyMs.toFixed(1)}ms`,
      };
    }

    case "cost-usd": {
      const maxCost = Number(assertion.value ?? 0.01);
      if (!Number.isFinite(maxCost) || maxCost < 0) {
        return {
          type: assertion.type,
          passed: false,
          score: 0,
          message: `Invalid cost-usd threshold: ${String(assertion.value)}`,
        };
      }
      const passed = response.costUsd <= maxCost;
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed
          ? `Cost $${response.costUsd.toFixed(6)} <= $${maxCost}`
          : `Cost $${response.costUsd.toFixed(6)} exceeded budget $${maxCost}`,
        expected: `<= $${maxCost}`,
        actual: `$${response.costUsd.toFixed(6)}`,
      };
    }

    case "word-count": {
      const words = countWords(output);
      const min = assertion.min ?? 0;
      const max = assertion.max ?? Number.POSITIVE_INFINITY;
      const passed = words >= min && words <= max;
      const rangeText = Number.isFinite(max) ? `[${min}, ${max}]` : `[${min}, inf)`;
      return {
        type: assertion.type,
        passed,
        score: passed ? 1 : 0,
        message: passed
          ? `Word count ${words} within ${rangeText}`
          : `Word count ${words} outside ${rangeText}`,
        expected: rangeText,
        actual: `${words} words`,
      };
    }

    case "similarity": {
      const reference = String(assertion.value ?? "");
      const threshold = assertion.threshold ?? 0.5;
      const similarity = computeTokenSimilarity(output, reference);
      const passed = similarity >= threshold;
      return {
        type: assertion.type,
        passed,
        score: Number(similarity.toFixed(4)),
        message: passed
          ? `Similarity ${similarity.toFixed(2)} >= ${threshold}`
          : `Similarity ${similarity.toFixed(2)} below threshold ${threshold}`,
        expected: `>= ${threshold}`,
        actual: similarity.toFixed(2),
      };
    }

    case "llm-rubric": {
      return {
        type: assertion.type,
        passed: false,
        score: 0,
        message: "llm-rubric requires async evaluation via evaluateAssertionAsync().",
      };
    }
  }
}

/**
 * Evaluates an assertion, supporting both synchronous deterministic checks
 * and async LLM-as-a-Judge (`llm-rubric`) assertions.
 */
export async function evaluateAssertionAsync(
  assertion: Assertion,
  response: ProviderResponse,
  context: { renderedPrompt: string; provider: LLMProvider }
): Promise<AssertionResult> {
  if (assertion.type === "llm-rubric") {
    return evaluateLlmRubric(
      assertion,
      context.renderedPrompt,
      response,
      context.provider
    );
  }
  return evaluateAssertion(assertion, response);
}
