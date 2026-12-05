/**
 * Renders a prompt template by interpolating `{{variable}}` placeholders.
 * Throws a descriptive error if any referenced variable is missing.
 */
export function renderTemplate(
  template: string,
  variables: Record<string, string | number | boolean> = {}
): string {
  const missing: string[] = [];

  const rendered = template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key)) {
      if (!missing.includes(key)) {
        missing.push(key);
      }
      return "";
    }
    const val = variables[key];
    return val === undefined ? "" : String(val);
  });

  if (missing.length > 0) {
    throw new Error(`Missing template variable(s): ${missing.join(", ")}`);
  }

  return rendered;
}
