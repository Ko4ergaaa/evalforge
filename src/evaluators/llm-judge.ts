import { createProvider, type LLMProvider } from "../providers/base.js";
import type { Assertion, AssertionResult, ProviderResponse } from "../types.js";
import { extractJsonCandidate } from "./assertions.js";

/**
 * Evaluates a model output against a natural-language rubric using an LLM judge.
 */
export async function evaluateLlmRubric(
  assertion: Assertion,
  renderedPrompt: string,
  response: ProviderResponse,
  defaultProvider: LLMProvider
): Promise<AssertionResult> {
  const rubric = assertion.rubric ?? String(assertion.value ?? "");
  if (!rubric.trim()) {
    return {
      type: "llm-rubric",
      passed: false,
      score: 0,
      message: "llm-rubric assertion requires a non-empty 'rubric' or 'value'.",
    };
  }

  const threshold = assertion.threshold ?? 0.7;
  const judge = assertion.judgeProvider
    ? createProvider(assertion.judgeProvider)
    : defaultProvider;

  const judgePrompt = [
    "EVALFORGE_JUDGE_RUBRIC",
    "You are an impartial LLM evaluation judge.",
    "Grade the candidate response against the rubric on a scale from 0.0 to 1.0.",
    "Return ONLY valid JSON with keys: {\"score\": number, \"passed\": boolean, \"reason\": string}.",
    "",
    "--- ORIGINAL PROMPT ---",
    renderedPrompt,
    "",
    "--- CANDIDATE RESPONSE ---",
    response.output || "(empty)",
    "",
    "--- GRADING RUBRIC ---",
    rubric,
  ].join("\n");

  let judgeReply: ProviderResponse;
  try {
    judgeReply = await judge.complete(judgePrompt, {
      systemPrompt: "Respond strictly with JSON containing score, passed, and reason.",
      temperature: 0,
    });
  } catch (err) {
    return {
      type: "llm-rubric",
      passed: false,
      score: 0,
      message: `Judge provider error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonCandidate(judgeReply.output));
  } catch {
    return {
      type: "llm-rubric",
      passed: false,
      score: 0,
      message: "Judge did not return valid JSON.",
      actual: judgeReply.output.slice(0, 160),
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      type: "llm-rubric",
      passed: false,
      score: 0,
      message: "Judge returned unexpected JSON structure.",
      actual: judgeReply.output.slice(0, 160),
    };
  }

  const record = parsed as Record<string, unknown>;
  const rawScore = typeof record["score"] === "number" ? record["score"] : undefined;
  const rawPassed = typeof record["passed"] === "boolean" ? record["passed"] : undefined;
  const reason =
    typeof record["reason"] === "string" && record["reason"].trim().length > 0
      ? record["reason"].trim()
      : "No reason provided";

  const clampedScore =
    rawScore !== undefined
      ? Math.max(0, Math.min(1, Number(rawScore.toFixed(4))))
      : rawPassed
        ? 1
        : 0;

  const passed =
    rawScore !== undefined ? clampedScore >= threshold : Boolean(rawPassed);

  return {
    type: "llm-rubric",
    passed,
    score: clampedScore,
    message: `${reason} (score=${clampedScore.toFixed(2)}, threshold=${threshold})`,
    expected: `>= ${threshold}`,
    actual: clampedScore.toFixed(2),
  };
}
