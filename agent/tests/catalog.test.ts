import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { accountModels, parseAccountModels } from "../catalog.ts";

function runtime(baseUrl?: string): ModelRuntime {
  return { getAuth: async () => ({ auth: { apiKey: "fixture-secret",
    baseUrl } }) } as unknown as ModelRuntime;
}
const entry = (slug: string, visibility = "list") => ({ slug, visibility,
  display_name: slug.toUpperCase() });

test("account catalog preserves ordering and omits hidden entries", () => {
  assert.deepEqual(parseAccountModels({ models: [entry("second"),
    entry("hidden", "hide"), entry("first")] }), [
    { id: "second", name: "SECOND" }, { id: "first", name: "FIRST" },
  ]);
  for (const value of [{ data: [] }, { models: [null] },
    { models: [entry("same"), entry("same")] },
    { models: [entry("invalid\nslug")] }]) {
    assert.throws(() => parseAccountModels(value), /Invalid account/);
  }
});

test("one pinned read-only request uses SDK-resolved auth", async () => {
  let requests = 0;
  const request: typeof fetch = async (url, options) => {
    requests++;
    assert.equal(url, "https://api.openai.com/v1/models");
    assert.equal(options?.redirect, "error");
    assert.equal(new Headers(options?.headers).get("Authorization"),
      "Bearer fixture-secret");
    return Response.json({ models: [entry("account-model")] });
  };

  assert.deepEqual(await accountModels(runtime(), request), [
    { id: "account-model", name: "ACCOUNT-MODEL" },
  ]);
  assert.equal(requests, 1);
});

test("failed account lookup never falls back to the SDK catalog", async () => {
  let requests = 0;
  const request: typeof fetch = async () => {
    requests++;
    return new Response("private provider body", { status: 403 });
  };

  await assert.rejects(accountModels(runtime(), request), (error: Error) => {
    assert.match(error.message, /HTTP 403/);
    assert.ok(!error.message.includes("private provider body"));
    return true;
  });
  assert.equal(requests, 1);
  await assert.rejects(accountModels(runtime("https://other.invalid"), request),
    /public OpenAI endpoint/);
  assert.equal(requests, 1);
});

test("account parser is bounded and rejects malformed JSON", async () => {
  const oversized: typeof fetch = async () =>
    new Response("x".repeat(4 * 1024 ** 2 + 1));
  const malformed: typeof fetch = async () => new Response("not JSON");

  await assert.rejects(accountModels(runtime(), oversized), /exceeds 4 MiB/);
  await assert.rejects(accountModels(runtime(), malformed), /not valid JSON/);
});
