// One terminal privacy boundary, not a second provider-error taxonomy.
// Keep SDK wording; omit raw JSON/HTML bodies and redact credential shapes.
const fields = "access_token|refresh_token|id_token|api_key|authorization";
const values = String.raw`(?:"[^"]*"|'[^']*'|[^\s,;}]+)`;
const assigned = new RegExp(
  String.raw`((?:${fields})["']?\s*[=:]\s*)` + values, "gi",
);

export function diagnostic(error: unknown): string {
  if (error instanceof SyntaxError) {
    return "Invalid JSON configuration/response.";
  }
  let text = error instanceof Error ? error.message : "Unknown error";
  const start = text.indexOf("{");
  if (start >= 0) {
    const prefix = text.slice(0, start).trim();
    let detail = "[provider response omitted]";
    try {
      const body = JSON.parse(text.slice(start, text.lastIndexOf("}") + 1));
      const problem = body.error ?? body;
      if (typeof problem.message === "string") detail = problem.message;
      const code = typeof problem === "string" ? problem : problem.code;
      if (typeof code === "string" && /^[a-z_]{1,64}$/.test(code)) {
        detail += ` [${code}]`;
      }
    } catch { /* A truncated/non-JSON body is never dumped to the terminal. */ }
    text = `${prefix} ${detail}`.trim();
  }
  // Strip markup, not numeric validation comparisons such as "<= 4096".
  text = text.split(/<(?:!doctype\b|\/?[a-z][\w:-]*(?:\s|\/?>)|!--)/i)[0];
  return terminalText(text).replace(/[\r\n\t]/g, " ") || "Request failed";
}

// Also used for bounded operator activity, never raw SDK/provider payloads.
export function terminalText(text: string, limit = 1000): string {
  return text.replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\bsk-[a-zA-Z0-9_-]+/g, "[redacted]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, "[redacted]")
    .replace(assigned, "$1[redacted]")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, " ").slice(0, limit);
}
