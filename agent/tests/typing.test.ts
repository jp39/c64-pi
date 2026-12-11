import { test } from "node:test";
import assert from "node:assert/strict";
import { Controller, CommandUncertain } from "../controller.ts";
import { Bookshelf } from "../manuals.ts";
import { createTools } from "../tools.ts";
import { Skills } from "../skills.ts";
import { Memory } from "../memory.ts";

class Keyboard extends Controller {
  chunks: string[] = [];
  active = false;
  failAt = 0;
  constructor() { super("unused"); }
  override async type(text: string, signal?: AbortSignal) {
    assert.equal(this.active, false, "Do not overlap native typing");
    signal?.throwIfAborted();
    this.chunks.push(text);
    if (this.chunks.length === this.failAt) {
      throw new CommandUncertain("a".repeat(32));
    }
    this.active = true;
    await Promise.resolve();
    this.active = false;
    return { command: { status: "applied" } };
  }
}

function typing(keyboard: Keyboard,
  fatal: (error: Error) => void = () => {
  assert.fail("Not a host failure");
}) {
  return createTools(keyboard, new Bookshelf("unused"), fatal,
    new Skills("unused"), new Memory("unused"))
    .find((tool) => tool.name === "type")!;
}

test("large paste uses sequential bounded native chunks", async () => {
  const keyboard = new Keyboard();
  const tool = typing(keyboard);
  const text = "A".repeat(4096);
  const progress: any[] = [];

  const output = await tool.execute("one", { text }, undefined,
    (value) => progress.push(value), {} as any);

  assert.equal(keyboard.chunks.join(""), text);
  assert.equal(keyboard.chunks.length, 16);
  assert.ok(keyboard.chunks.every((chunk) => chunk.length === 256));
  assert.equal(progress.length, 16);
  assert.deepEqual(progress.at(-1).details.typing,
    { entered: 4096, total: 4096 });
  const value = JSON.parse((output.content[0] as any).text);
  assert.equal(value.typed_characters, 4096);
});

test("typing prefers line boundaries without altering the input", async () => {
  const keyboard = new Keyboard();
  const text = '10 PRINT "HELLO"\n'.repeat(60);

  await typing(keyboard).execute("one", { text }, undefined,
    undefined, {} as any);

  assert.equal(keyboard.chunks.join(""), text);
  assert.ok(keyboard.chunks.length > 1);
  assert.ok(keyboard.chunks.every((chunk) => chunk.length <= 256));
  assert.ok(keyboard.chunks.every((chunk) => chunk.endsWith("\n")));
});

test("uncertain middle chunk stops the paste without replay", async () => {
  const keyboard = new Keyboard();
  keyboard.failAt = 2;
  let failure: Error | undefined;
  const tool = typing(keyboard, (error) => { failure = error; });
  const progress: any[] = [];

  await assert.rejects(tool.execute("one", { text: "A".repeat(900) },
    undefined, (value) => progress.push(value), {} as any), CommandUncertain);

  assert.ok(failure instanceof CommandUncertain);
  assert.equal(keyboard.chunks.length, 2);
  assert.equal(progress.length, 1);
  assert.equal(progress[0].details.typing.entered, 256);
});

test("cancellation between chunks never sends the next chunk", async () => {
  const keyboard = new Keyboard();
  const stop = new AbortController();

  await assert.rejects(typing(keyboard).execute("one",
    { text: "A".repeat(900) }, stop.signal, () => stop.abort(), {} as any),
  { name: "AbortError" });

  assert.equal(keyboard.chunks.length, 1);
});

test("oversized and non-ASCII input fail before any native input", async () => {
  const keyboard = new Keyboard();
  const tool = typing(keyboard);

  for (const text of ["A".repeat(4097), "\u00e9"]) {
    const output = await tool.execute("one", { text }, undefined,
      undefined, {} as any);
    assert.equal(typeof (output.details as any).error, "string");
  }
  assert.deepEqual(keyboard.chunks, []);
  assert.match(tool.description, /4096/);
  assert.match(tool.description, /80 characters/);
});
