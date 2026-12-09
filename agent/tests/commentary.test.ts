import { test } from "node:test";
import assert from "node:assert/strict";
import { Commentary } from "../commentary.ts";

// Only the discriminants/payloads inspected by the bridge matter here.
const event = (type: string, value = ""): any => ({
  type, delta: value, content: value,
});

test("current public reply is forwarded as bounded UTF-8", async (t) => {
  const sent: string[] = [];
  const bridge = new Commentary(async ({ text }) => { sent.push(text); },
    () => assert.fail("unexpected warning"));
  t.after(() => bridge.close());

  bridge.update(event("thinking_delta", "private"));
  bridge.update(event("toolcall_delta", "arguments"));
  await bridge.flush();
  assert.deepEqual(sent, [""]);

  bridge.update(event("text_start"));
  bridge.update(event("text_delta", "hello"));
  bridge.update(event("text_delta", " world"));
  await bridge.flush();
  assert.equal(sent.at(-1), "hello world");

  bridge.update(event("text_end", "authoritative"));
  await bridge.flush();
  assert.equal(sent.at(-1), "authoritative");

  bridge.update(event("text_start"));
  bridge.update(event("text_delta", "next"));
  await bridge.flush();
  assert.equal(sent.at(-1), "next");

  const count = sent.length;
  bridge.update(event("text_end", "next"));
  await bridge.drain();
  assert.equal(sent.length, count, "Do not refresh a fading caption");

  bridge.update(event("text_start"));
  bridge.update(event("text_delta", "next"));
  await bridge.flush();
  assert.equal(sent.length, count + 1, "A new identical reply shows again");

  bridge.update(event("text_end", "\\\"\n".repeat(500) + "\u2603"));
  await bridge.flush();
  const text = sent.at(-1)!;
  assert.ok(Buffer.byteLength(text) <= 8192);
  assert.equal(text.slice(0, 3), "\\\"\n");
  assert.ok(text.endsWith("\u2603"));
  assert.equal(Buffer.from(text).toString("utf8"), text);
  const request = { version: 1, id: Number.MAX_SAFE_INTEGER,
    op: "commentary", text };
  assert.ok(Buffer.byteLength(JSON.stringify(request) + "\n") <= 65536);
});

test("long replies retain their beginning and actual model ID", async (t) => {
  const sent: any[] = [];
  const bridge = new Commentary(async (caption) => { sent.push(caption); },
    () => assert.fail("unexpected warning"));
  t.after(() => bridge.close());

  bridge.update(event("text_start"), "provider/model-a");
  bridge.update(event("text_delta", "FIRST " + "é".repeat(9000)));
  await bridge.flush();

  const first = sent.at(-1);
  assert.equal(first.model, "provider/model-a");
  assert.ok(first.text.startsWith("FIRST "));
  assert.ok(first.text.endsWith("…"));
  assert.ok(Buffer.byteLength(first.text) <= 8192);
  assert.equal(Buffer.from(first.text).toString("utf8"), first.text);
  assert.ok(Buffer.byteLength(JSON.stringify(first)) < 65536);

  bridge.update(event("text_start"), "model-b");
  bridge.update(event("text_end", "next"));
  await bridge.flush();
  assert.equal(sent.at(-1).model, "model-b");
  assert.notEqual(sent.at(-1).reply, first.reply);
});

test("one in-flight update coalesces later text", async (t) => {
  const sent: string[] = [];
  let finish: (() => void) | undefined;
  const bridge = new Commentary(({ text }) => {
    sent.push(text);
    return new Promise<void>((resolve) => { finish = resolve; });
  }, () => assert.fail("unexpected warning"));
  t.after(() => bridge.close());

  const first = bridge.flush();
  bridge.update(event("text_start"));
  bridge.update(event("text_delta", "newest"));
  await bridge.flush();
  assert.deepEqual(sent, [""]);

  finish!();
  await first;
  const second = bridge.flush();
  assert.deepEqual(sent, ["", "newest"]);
  finish!();
  await second;
});

test("transport failures warn once and never retry", async () => {
  let calls = 0;
  let warnings = 0;
  const bridge = new Commentary(async () => {
    calls++;
    throw new Error("transport failed");
  }, () => { warnings++; });

  await bridge.flush();
  bridge.update(event("text_delta", "later"));
  await bridge.flush();
  bridge.close();

  assert.equal(calls, 1);
  assert.equal(warnings, 1);
});

test("shutdown aborts display I/O without a warning", async () => {
  let signal: AbortSignal | undefined;
  let reject: ((error: Error) => void) | undefined;
  const bridge = new Commentary((_text, incoming) => {
    signal = incoming;
    return new Promise<void>((_resolve, fail) => { reject = fail; });
  }, () => assert.fail("shutdown is not a failure"));

  const pending = bridge.flush();
  bridge.close();
  reject!(new Error("cancelled"));
  await pending;

  assert.equal(signal?.aborted, true);
});
