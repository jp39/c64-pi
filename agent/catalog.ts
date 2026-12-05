// Pi's catalog describes models; it is not an account entitlement check.
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";

export function parseAccountModels(value: unknown) {
  const models = (value as any)?.models;
  if (!Array.isArray(models) || models.length > 1000) {
    throw new Error("Invalid account model catalog response.");
  }
  const result: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const model of models) {
    if (!model || typeof model !== "object") {
      throw new Error("Invalid account model catalog entry.");
    }
    if (model.visibility !== "list") continue;
    if (typeof model.slug !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(model.slug) ||
        typeof model.display_name !== "string" ||
        !model.display_name.trim() || model.display_name.length > 256 ||
        /[\x00-\x1f\x7f]/.test(model.display_name) || seen.has(model.slug)) {
      throw new Error("Invalid account model catalog entry.");
    }
    seen.add(model.slug);
    result.push({ id: model.slug, name: model.display_name });
  }
  return result;
}

export async function accountModels(runtime: ModelRuntime,
  request: typeof fetch = fetch) {
  const signal = AbortSignal.timeout(30000);
  // Resolve/refresh through the resident's SDK store, not another app's files.
  const resolved = await runtime.getAuth("openai", { signal });
  if (!resolved?.auth.apiKey) {
    throw new Error("Sign in to this resident before listing models.");
  }
  const base = "https://api.openai.com/v1";
  if (resolved.auth.baseUrl &&
      resolved.auth.baseUrl.replace(/\/$/, "") !== base) {
    throw new Error("Account model listing requires the public OpenAI " +
      "endpoint; do not redirect subscription credentials.");
  }
  const response = await request(`${base}/models`, {
    headers: { ...resolved.auth.headers,
      Authorization: `Bearer ${resolved.auth.apiKey}`,
      Accept: "application/json" },
    signal, redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Account model listing failed " +
      `(HTTP ${response.status}). No response body printed; no fallback ` +
      "to the general SDK catalog.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty account model catalog.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > 4 * 1024 ** 2) {
        throw new Error("Account model catalog exceeds 4 MiB.");
      }
      chunks.push(part.value);
    }
    let value: unknown;
    try { value = JSON.parse(Buffer.concat(chunks).toString()); }
    catch { throw new Error("Account model catalog is not valid JSON."); }
    return parseAccountModels(value);
  } finally { await reader.cancel().catch(() => {}); }
}
