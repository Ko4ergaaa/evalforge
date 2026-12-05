import { describe, expect, it } from "vitest";
import { renderTemplate } from "../src/template.js";

describe("renderTemplate", () => {
  it("interpolates variables with optional whitespace", () => {
    const out = renderTemplate("Hello {{ name }}, tier={{tier}}!", {
      name: "Alice",
      tier: 2,
    });
    expect(out).toBe("Hello Alice, tier=2!");
  });

  it("throws a descriptive error when variables are missing", () => {
    expect(() =>
      renderTemplate("User {{user}} asked {{question}}", { user: "Bob" })
    ).toThrow("Missing template variable(s): question");
  });

  it("returns static templates unchanged", () => {
    expect(renderTemplate("Static prompt")).toBe("Static prompt");
  });
});
