import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "../src/providers/gemini.js";

const originalFetch = globalThis.fetch;
const originalKey = process.env["GEMINI_API_KEY"];

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) {
    delete process.env["GEMINI_API_KEY"];
  } else {
    process.env["GEMINI_API_KEY"] = originalKey;
  }
  vi.restoreAllMocks();
});

describe("GeminiProvider", () => {
  it("sends API key in x-goog-api-key header (never in URL) and parses usage", async () => {
    process.env["GEMINI_API_KEY"] = "test-gemini-secret";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: "Gemini OK" }] },
            },
          ],
          usageMetadata: {
            promptTokenCount: 120,
            candidatesTokenCount: 30,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const provider = new GeminiProvider({
      type: "gemini",
      model: "gemini-2.5-flash",
      systemPrompt: "Be concise.",
    });

    const res = await provider.complete("Say hello");
    expect(res.output).toBe("Gemini OK");
    expect(res.promptTokens).toBe(120);
    expect(res.completionTokens).toBe(30);
    expect(res.costUsd).toBeGreaterThan(0);

    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).not.toContain("test-gemini-secret");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "test-gemini-secret"
    );
  });

  it("retries on 429 and surfaces prompt safety blocks", async () => {
    process.env["GEMINI_API_KEY"] = "test-gemini-secret";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            promptFeedback: { blockReason: "SAFETY" },
          }),
          { status: 200 }
        )
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const provider = new GeminiProvider({
      type: "gemini",
      model: "gemini-2.5-flash",
      maxRetries: 1,
    });

    await expect(provider.complete("blocked prompt")).rejects.toThrow(
      "Gemini prompt blocked: SAFETY"
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws when API key env var is missing", async () => {
    delete process.env["GEMINI_API_KEY"];
    const provider = new GeminiProvider({ type: "gemini", model: "gemini-2.5-flash" });
    await expect(provider.complete("hi")).rejects.toThrow("GEMINI_API_KEY");
  });
});
