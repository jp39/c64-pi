import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { getCapabilities, setCapabilities }
  from "@earendil-works/pi-tui";
import type { ExtensionAPI, ExtensionCommandContext }
  from "@earendil-works/pi-coding-agent";
import { Controller, RemoteError } from "../controller.ts";
import { registerC64Command } from "../debug-commands.ts";
import { png } from "./fixture.ts";

type Command = Parameters<ExtensionAPI["registerCommand"]>[1];

function fixture() {
  const commands = new Map<string, Command>();
  const calls: string[] = [];
  const lines: string[] = [];
  const notices: string[] = [];
  const rows = ["READY.".padEnd(40), ...Array<string>(24).fill(" ".repeat(40))];
  const controller = new Controller("unused");
  controller.request = async (op) => {
    calls.push(op);
    switch (op) {
      case "list_disks": return { metadata: { disks: [{
        id: "a".repeat(64), label: "Scratch", readonly: false,
        initialized: true,
      }] },
        image: Buffer.alloc(0), audio: Buffer.alloc(0) };
      case "screen_text": return { metadata: { epoch: 0, snapshot_ns: 2,
        screen_text: { rows, encoding: "unicode",
          captured_ns: 1, sequence: 1 } },
        image: Buffer.alloc(0), audio: Buffer.alloc(0) };
      case "observe": return { metadata: { image: { byte_length: png.length } },
        image: png, audio: Buffer.alloc(0) };
      case "status": throw new RemoteError("ControlsUnavailable");
      default: assert.fail(`Unexpected operation: ${op}`);
    }
  };
  registerC64Command({ registerCommand: (name, spec) => {
    commands.set(name, spec);
  } }, controller);
  const ctx = {
    mode: "tui", isIdle: () => true,
    ui: {
      select: async (_title: string, choices: string[]) =>
        choices.includes("list_disks") ? "list_disks" : "text",
      notify: (message: string) => notices.push(message),
      custom: async (factory: (...args: any[]) => {
        render(width: number): readonly string[];
      }) => {
        const tui = { terminal: { rows: 60 } };
        const theme = { fg: (_color: string, value: string) => value };
        lines.push(...factory(tui, theme).render(80));
      },
    },
  } as unknown as ExtensionCommandContext;
  return { commands, ctx, calls, lines, notices };
}

test("preview commands read tools without emitting model messages",
  async (t) => {
    // Exercise the saved-PNG fallback regardless of the developer's terminal.
    const capabilities = getCapabilities();
    setCapabilities({ ...capabilities, images: null });
    t.after(() => setCapabilities(capabilities));

    const { commands, ctx, calls, lines, notices } = fixture();
    assert.deepEqual([...commands.keys()], ["c64"]);
    const command = commands.get("c64")!;
    const completions = await command.getArgumentCompletions?.("observe ");
    assert.deepEqual(completions?.map((item) => item.value),
      ["observe text", "observe image"]);

    await command.handler("", ctx); // Picker: list_disks.
    await command.handler("observe", ctx); // Picker: text.
    await command.handler("observe image", ctx);
    await command.handler("status", ctx);

    assert.deepEqual(calls, ["list_disks", "screen_text", "observe", "status"]);
    const output = lines.join("\n");
    assert.match(output, /"label": "Scratch"/);
    assert.ok(!output.includes("readonly"));
    assert.ok(!output.includes("initialized"));
    assert.ok(output.includes(`"${"READY.".padEnd(40)}"`));
    assert.match(output, /"byte_length":/);
    const saved = lines.find((line) => line.startsWith("PNG saved: "));
    assert.ok(saved, "The PNG path must be visible without inline images");
    const path = saved.slice("PNG saved: ".length).trimEnd();
    t.after(() => rm(dirname(path), { recursive: true, force: true }));
    assert.deepEqual(await readFile(path), png);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    assert.ok(!output.includes(png.toString("base64")));
    assert.deepEqual(notices, ["ControlsUnavailable"]);
  });

test("preview commands reject invalid arguments and wait for an idle task",
  async () => {
    const { commands, ctx, calls, notices } = fixture();
    const command = commands.get("c64")!;
    await command.handler("reset", ctx);
    await command.handler("status", { ...ctx, isIdle: () => false });
    await command.handler("observe image", { ...ctx, mode: "print" });

    assert.deepEqual(calls, []);
    assert.match(notices[0], /Run \/c64 to see the available previews/);
    assert.match(notices[1], /Press Esc.*rerun \/c64/);
  });
