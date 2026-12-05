// The model sees only these tools. Paths and credentials are operator inputs.
import { Type as T, type TSchema } from "typebox";
import { Value } from "typebox/value";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller, RemoteError } from "./controller.ts";
import { Bookshelf, sources } from "./manuals.ts";
import { HostPowerUncertain, type HostPower } from "./host.ts";

type Result = Awaited<ReturnType<ToolDefinition["execute"]>>;
const result = (value: unknown): Result => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  details: value && typeof value === "object" && "error" in value ?
    { error: value.error } : {},
});
// The operator preview and the model use the same read-only result builders.
export function screenReaders(controller: Controller) {
  return {
    async observe(text: boolean, signal?: AbortSignal): Promise<Result> {
      if (text) return result(await controller.screenText(signal));
      const capture = await controller.observe(signal);
      const output = result(capture.metadata);
      output.content.push({ type: "image", mimeType: "image/png",
        data: capture.image.toString("base64") });
      return output;
    },
    async listDisks(signal?: AbortSignal): Promise<Result> {
      const capture = await controller.request("list_disks", {}, signal);
      return result(capture.metadata.disks);
    },
    async status(signal?: AbortSignal): Promise<Result> {
      return result(await controller.status(signal));
    },
  };
}

const object = (fields: Record<string, TSchema> = {}) =>
  T.Object(fields, { additionalProperties: false });
const integer = (minimum: number, maximum: number) =>
  T.Integer({ minimum, maximum });
const duration = T.Optional(integer(1, 60000));
const names = T.Optional(T.Array(T.String({ minLength: 1, maxLength: 9 }), {
  maxItems: 16,
  description: "One printable ASCII key or return, runstop, restore, delete, " +
    "home, up/down/left/right, shift, commodore, ctrl, space, f1 through f8.",
}));

export function createTools(controller: Controller, shelf: Bookshelf,
  fatal: (error: Error) => void, power?: HostPower): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  const add = (name: string, description: string, parameters: TSchema,
    fn: (args: any, signal?: AbortSignal,
      update?: Parameters<ToolDefinition["execute"]>[3]) => Promise<Result>,
    host = false) => {
    tools.push({
      name, label: name, description, parameters, executionMode: "sequential",
      async execute(_id, args, signal, update) {
        signal?.throwIfAborted();
        if (!Value.Check(parameters, args)) {
          return result({ error: "Invalid tool arguments" });
        }
        try {
          if (host) await power?.requireOn(signal);
          return await fn(args, signal, update);
        }
        catch (error) {
          // Expected cancellation is not a broken host. Uncertain commands
          // deliberately do not match this branch and remain fatal.
          if (signal?.aborted && error instanceof Error &&
              (error.name === "AbortError" ||
               error.message === "Host request cancelled")) throw error;
          const transportFailure = host && !(error instanceof RemoteError) &&
            !(error instanceof RangeError);
          if (error instanceof HostPowerUncertain || transportFailure) {
            fatal(error instanceof Error ? error : new Error("Host failure"));
            throw error;
          }
          const message = error instanceof Error ? error.message :
            "Tool failed";
          return result({ error: message });
        }
      },
    });
  };
  const control = (op: string, args: any, signal?: AbortSignal) =>
    controller.command(op, args, signal).then(result);

  if (power) {
    add("power_on", "Start the C64 if off. No-op if already on.", object(),
      async (_args, signal) => result(await power.on(signal)));
    add("power_off", "Turn off the C64 if on. Save your work first; " +
      "unsaved RAM is lost. No-op if already off.", object(),
      async (_args, signal) => result(await power.off(signal)));
    add("power_status", "Check whether the C64 is on, off, or unknown.",
      object(), async (_args, signal) => result(await power.status(signal)));
  }

  const readers = screenReaders(controller);
  add("observe", 'Look at the television. Required: pass {"text":true} ' +
    'for a text grid or {"text":false} for a screenshot. Never pass {}. ' +
    "Tildes mark unreadable cells. Choose a screenshot if text fails, " +
    "is unclear, or graphics are present.",
    object({ text: T.Boolean({
      description: "Required. true = text grid; false = screenshot.",
    }) }),
    ({ text }, signal) => readers.observe(text, signal), true);
  add("type", "Type up to 4096 ASCII characters in ordered batches. " +
    "Keep BASIC source lines within 80 characters. Waits for typing, NOT " +
    "completion of LOAD or SAVE. Never replay a partly entered program.",
    object({ text: T.String({ minLength: 1, maxLength: 4096 }) }),
    async ({ text }, signal, update) => {
      if (!/^[\x20-\x7e\r\n]{1,4096}$/.test(text)) {
        throw new RangeError("Type accepts printable ASCII and line breaks");
      }
      let receipt = {};
      let entered = 0;
      while (entered < text.length) {
        signal?.throwIfAborted();
        let end = Math.min(entered + 256, text.length);
        // Prefer whole lines, but do not alter/synthesize guest keystrokes.
        const newline = text.lastIndexOf("\n", end - 1) + 1;
        if (newline > entered && end < text.length) end = newline;
        receipt = await controller.type(text.slice(entered, end), signal);
        entered = end;
        update?.({ content: [], details: { typing: {
          entered, total: text.length,
        } } });
      }
      return result({ ...receipt, typed_characters: entered });
    }, true);
  add("keys", "Independent down/up; down defaults to 1000 ms. Cancels typing.",
    object({ down: names, up: names, duration_ms: duration,
      release_all: T.Optional(T.Boolean()) }), async (args, signal) => {
      const { down = [], up = [], release_all = false, duration_ms } = args;
      if (!down.length && duration_ms !== undefined) {
        throw new RangeError("Duration requires down keys");
      }
      return control("keys", { down, up, release_all,
        ...(down.length ? { duration_ms: duration_ms ?? 1000 } : {}),
      }, signal);
    }, true);
  const buttons = T.Array(T.Union(["up", "down", "left", "right", "fire"]
    .map((name) => T.Literal(name))), { maxItems: 5 });
  add("joystick", "Hold physical port controls; [] neutralizes the port.",
    object({ port: integer(1, 2), buttons, duration_ms: duration }),
    async ({ port, buttons, duration_ms }, signal) => {
      if (!buttons.length && duration_ms !== undefined) {
        throw new RangeError("Neutral joystick must omit duration");
      }
      return control("joystick", { port, buttons,
        ...(buttons.length ? { duration_ms: duration_ms ?? 1000 } : {}),
      }, signal);
    }, true);
  add("list_disks", "Read disk-box labels and IDs, NOT files inside disks.",
    object(), (_args, signal) => readers.listDisks(signal), true);
  add("insert_disk", "Insert a persistent working disk from the disk box.",
    object({ disk_id: T.String({ pattern: "^[0-9a-f]{64}$" }),
      readonly: T.Optional(T.Boolean()) }),
    (args, signal) => control("insert_disk", args, signal), true);
  for (const [op, description] of [
    ["eject_disk", "Eject the disk; don't interrupt a write."],
    ["reset", "Reset the C64. Unsaved RAM is lost; disk state is kept."],
  ]) {
    add(op, description, object(),
      (args, signal) => control(op, args, signal), true);
  }
  add("status", "Check keyboard, joystick, disk, and typing state.", object(),
    (_args, signal) => readers.status(signal), true);
  add("wait", "Let the computer run for up to five seconds.",
    object({ milliseconds: integer(0, 5000) }), async (args, signal) => {
      const { milliseconds } = args;
      await sleep(milliseconds, undefined, { signal });
      return result({ waited_ms: milliseconds });
    }, true);

  const manual = T.Union(Object.keys(sources).map((id) => T.Literal(id)));
  const start = T.Optional(integer(1, 100000));
  add("list_manuals", "See which Commodore books are on the shelf.", object(),
    async () => result(await shelf.list()));
  add("search_manual", "Find a literal phrase; get transcription line numbers.",
    object({ manual_id: manual,
      query: T.String({ minLength: 1, maxLength: 120 }),
      start_line: start }), async ({ manual_id, query, start_line }) =>
      result(await shelf.search(manual_id, query, start_line)));
  add("read_manual", "Open a book at transcription lines, NOT printed pages.",
    object({ manual_id: manual, start_line: start,
      line_count: T.Optional(integer(1, 120)) }),
    async ({ manual_id, start_line, line_count }) =>
      result(await shelf.read(manual_id, start_line, line_count)));
  return tools;
}
