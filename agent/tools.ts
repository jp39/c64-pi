// Only scoped C64, knowledge, and private memory tools reach the model.
import { Type as T, type TSchema } from "typebox";
import { Value } from "typebox/value";
import type { ToolDefinition } from "@earendil-works/pi-coding-agent";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller, RemoteError } from "./controller.ts";
import { Bookshelf, sources } from "./manuals.ts";
import { Skills, skillIdPattern, skillLimit } from "./skills.ts";
import { HostPowerUncertain, type HostPower } from "./host.ts";
import { Memory, memoryLimit } from "./memory.ts";

// One limit drives both admission and the model-visible instructions.
export const maxToolCalls = 32;
const batchPolicy = `Batch limit: ${maxToolCalls} total calls per assistant ` +
  "response across all tools, executed sequentially. Oversized batches " +
  "are rejected entirely before execution; split longer plans across " +
  "responses.";

type Result = Awaited<ReturnType<ToolDefinition["execute"]>>;
const result = (value: unknown): Result => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  details: value && typeof value === "object" && "error" in value ?
    { error: value.error } : {},
});
// The operator preview and the model use the same read-only result builders.
export function screenReaders(controller: Controller) {
  return {
    async observe(text: boolean, signal?: AbortSignal,
      history?: { history_ms: number; frames: number }): Promise<Result> {
      if (text) return result(await controller.screenText(signal));
      const capture = await controller.observe(signal, history);
      const output = result(capture.metadata);
      const images = capture.images ?? [capture.image];
      for (const [i, image] of images.entries()) {
        if (capture.images) {
          const info = capture.metadata.images[i];
          const age = (capture.metadata.snapshot_ns - info.captured_ns) / 1e6;
          output.content.push({ type: "text", text:
            `Frame ${i + 1}: ${age.toFixed(1)} ms before snapshot; ` +
            `sequence ${info.sequence}` });
        }
        output.content.push({ type: "image", mimeType: "image/png",
          data: image.toString("base64") });
      }
      return output;
    },
    async listDisks(signal?: AbortSignal): Promise<Result> {
      const capture = await controller.request("list_disks", {}, signal);
      const disks = capture.metadata.disks;
      if (!Array.isArray(disks)) throw new Error("Invalid host disk box");
      // Project older hosts too: physical protection and allocation are
      // host details, not extra information on the box label.
      return result(disks.map((disk) => {
        if (!disk || typeof disk.id !== "string" ||
            (disk.label !== null && typeof disk.label !== "string")) {
          throw new Error("Invalid host disk box");
        }
        return { id: disk.id, label: disk.label };
      }));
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
  fatal: (error: Error) => void, skills: Skills, memory: Memory,
  power?: HostPower): ToolDefinition[] {
  const tools: ToolDefinition[] = [];
  const add = (name: string, description: string, parameters: TSchema,
    fn: (args: any, signal?: AbortSignal,
      update?: Parameters<ToolDefinition["execute"]>[3]) => Promise<Result>,
    host = false) => {
    tools.push({
      name, label: name, description: `${description} ${batchPolicy}`,
      parameters, executionMode: "sequential",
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
    add("power_on", "Start the C64 if off. Required: explicitly choose " +
      "firmware: stock or jiffydos on every call; this tool has no default. " +
      "Check power_status first. JiffyDOS speeds compatible disk transfers, " +
      "not the CPU or typing. Consult the jiffydos manual for commands. " +
      "Missing ROMs are an error, never a fallback to stock. Already on " +
      "with the requested firmware is a no-op; a different or unknown " +
      "firmware is an error. Save work and explicitly power off before " +
      "changing it. Success means running, not boot complete. Wait and " +
      "observe; early images may be black and text may fail. Wait for " +
      "READY. before typing on a normal BASIC boot.",
      object({ firmware: T.Union([
        T.Literal("stock"), T.Literal("jiffydos"),
      ], { description: "Fixed firmware profile. Check availability with " +
        "power_status. No automatic restart or fallback." }) }),
      async ({ firmware }, signal) => result(await power.on(firmware, signal)));
    add("power_off", "Turn off the C64 if on. Save your work first; " +
      "unsaved RAM is lost. No-op if already off.", object(),
      async (_args, signal) => result(await power.off(signal)));
    add("power_status", "Check power state, active firmware (or unknown), " +
      "and available firmware profiles. The launcher normally starts or " +
      "attaches to the computer before your turn. " +
      "Check before using host tools; if off, use power_on and wait for " +
      "success. If already on, preserve the current activity. Unknown " +
      "state needs inspection, not repeated start/stop attempts.",
      object(), async (_args, signal) => result(await power.status(signal)));
  }

  const readers = screenReaders(controller);
  add("observe", 'Look at the television. Use {"text":true} to read ' +
    "text: BASIC, disk directories, source editors, and assembler " +
    "messages. Do not request screenshots merely to read text. When " +
    "entering a text interface, try text mode first; keep using it while " +
    "the needed content is readable. Text comes from screen pixels, not " +
    "memory; colors and cursor appearance are omitted. Rows contain " +
    "40 cells each, including recognized Unicode graphic symbols. " +
    "These symbols are observations, not necessarily typeable input. Use " +
    '{"text":false} only when recognition fails, unreadable cells affect ' +
    "the task, or you need visual information such as graphics, colors, " +
    "cursor appearance, or motion. Border color effects do not prevent " +
    "text recognition. Decorative graphics do not require screenshots " +
    "when the needed text is readable. Use multiple image " +
    "frames when " +
    "movement or timing matters: playing games, identifying moving " +
    "characters, determining direction or speed, studying jumps or enemy " +
    "patterns, and checking the effects of controls. A single image cannot " +
    "establish movement direction; use it for appearance or static screens. " +
    'For gameplay motion, start with {"text":false,"history_ms":2000,' +
    '"frames":8}. For rapid animation or blinking/fast-spinning cursors ' +
    '(such as PET-Draw\'s), try {"text":false,"history_ms":200,"frames":10}; ' +
    "widen the window if needed. History looks backward from now, not " +
    "forward. To study a control's effect, observe soon afterward and " +
    "choose a window covering the action. The C64 keeps running during " +
    "inference; actions older than retained history cannot be recovered. " +
    'Required: pass {"text":true} for a text grid or {"text":false} ' +
    "for image(s). Never pass {}. Tildes mark unreadable text cells. " +
    "Multi-frame requests require text:false, history_ms (1-30000), and " +
    "frames (1-16) together. Images are chronological, sampled across " +
    "available history; one frame selects the latest. Default retention " +
    "is 10000 ms. Native frames are about 20 ms apart (~50 fps PAL); " +
    "returned spacing depends on the window and count, with actual " +
    "timestamps reported. Partial history is explicit after startup/reset " +
    "or storage limits.",
    object({ text: T.Boolean({
      description: "Required. Use true to read text, including source " +
        "editors and assembler messages. Use false only for failed " +
        "recognition, important unreadable cells, or needed visual " +
        "details/motion. Do not use screenshots merely to read text.",
    }), history_ms: T.Optional(T.Integer({ minimum: 1, maximum: 30000,
      description: "Look back this many milliseconds for motion. Requires " +
        "text:false and frames. Try 2000 for gameplay or 200 for rapid " +
        "animation. Actual coverage depends on retained history.",
    })), frames: T.Optional(T.Integer({ minimum: 1, maximum: 16,
      description: "Number of chronological images to sample across " +
        "history_ms. Requires text:false and history_ms. Try 8 for " +
        "gameplay or 10 for rapid animation; 1 selects the latest frame.",
    })) }),
    ({ text, history_ms, frames }, signal) => {
      if ((history_ms === undefined) !== (frames === undefined) ||
          (text && history_ms !== undefined)) {
        throw new RangeError("History requires text:false, history_ms, " +
          "and frames together");
      }
      return readers.observe(text, signal, history_ms === undefined ?
        undefined : { history_ms, frames });
    }, true);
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
  add("list_disks", "Look through the disk box. A label is the writing " +
    "physically on a disk's front sticker, not its C64 directory name " +
    "or a filename. null means a blank sticker, not an empty disk. " +
    "Use IDs to identify disks, not list position. This does not read " +
    "files inside disks; inspect contents through the C64.",
    object(), (_args, signal) => readers.listDisks(signal), true);
  add("label_disk", "Write or change the text physically on a storage " +
    "disk's front sticker. This label is not the C64 directory name or " +
    "a filename. Pass disk_id and label (0-64 printable ASCII characters); " +
    "an empty string erases the sticker text. The writing persists across " +
    "sessions without changing the disk ID, on-disk name, contents, " +
    "current insertion, or held input. Software stickers cannot be changed.",
    object({ disk_id: T.String({ pattern: "^[0-9a-f]{64}$" }),
      label: T.String({ maxLength: 64, pattern: "^[\\x20-\\x7e]*$",
        description: "Text written physically on the disk's front sticker, " +
          "not its C64 directory name or a filename. Empty erases the text.",
      }) }),
    (args, signal) => control("label_disk", args, signal), true);
  add("set_sid_mode", "Set the physical SID switch: mirror (default) " +
    "sends normal SID writes and aliases to both chips; dual independently " +
    "addresses SID 1 at $D400 and SID 2 at $D420. SID 1 is left, SID 2 " +
    "right. Match the player's second-SID address or use SID-Wizard's " +
    "2SID build. Switching during playback is allowed but can click or " +
    "leave voices temporarily inconsistent; prefer stop, switch, restart. " +
    "No register copying, reset, or input release occurs.",
    object({ mode: T.Union([T.Literal("mirror"), T.Literal("dual")]) }),
    async ({ mode }, signal) => {
      const receipt = await controller.command("set_sid_mode", { mode },
        signal);
      return result({ ...receipt, sid_mode: mode, sid2_address: 0xd420 });
    }, true);
  add("select_drive", "Replace the equipment at device 8 without resetting " +
    "the C64: choose the 1541 floppy drive or the read-only SD2IEC card " +
    "drive. Check status for sd2iec_available first. Switch while idle, " +
    "preferably at BASIC, not during loading or saving. Software may need " +
    "restarting to recognize the replacement. RAM is not cleared, and the " +
    "drives remember their media/eject state. SD2IEC starts at card root; " +
    "browse directories through C64 commands. Standard IEC and JiffyDOS " +
    "are supported; other fastloaders and arbitrary 1541 code are not.",
    object({ drive: T.Union([T.Literal("1541"), T.Literal("sd2iec")]) }),
    (args, signal) => control("select_drive", args, signal), true);
  add("insert_disk", "Insert catalog media into the selected drive: D64 " +
    "floppies use the 1541; IMG SD cards use SD2IEC. Use select_drive " +
    "first if needed. No host paths. Software and SD cards are always " +
    "write-protected, even with readonly:false. Storage D64s are writable " +
    "unless readonly:true; saves persist. A storage floppy starts blank " +
    "on first insertion; existing saves are never replaced.",
    object({ disk_id: T.String({ pattern: "^[0-9a-f]{64}$" }),
      readonly: T.Optional(T.Boolean()) }),
    (args, signal) => control("insert_disk", args, signal), true);
  for (const [op, description] of [
    ["eject_disk", "Eject the selected drive\'s floppy or SD card. " +
      "Don\'t interrupt a write."],
    ["reset", "Reset the C64 as a last resort. Unsaved RAM is lost; " +
      "disk state is kept. Never interrupt a disk write. Allow time to " +
      "boot afterward; initial captures may be blank or unreadable."],
  ]) {
    add(op, description, object(),
      (args, signal) => control(op, args, signal), true);
  }
  add("status", "Check input, disk, typing, and SID switch state.", object(),
    (_args, signal) => readers.status(signal), true);
  add("wait", "Let the computer run for up to five seconds.",
    object({ milliseconds: integer(0, 5000) }), async (args, signal) => {
      const { milliseconds } = args;
      await sleep(milliseconds, undefined, { signal });
      return result({ waited_ms: milliseconds });
    }, true);

  const skillId = T.String({ minLength: 1, maxLength: 64,
    pattern: skillIdPattern });
  const skillText = T.String({ minLength: 1, maxLength: skillLimit,
    description: "Complete SKILL.md: YAML frontmatter with name matching " +
      "skill_id and a one-line description (1-256 UTF-8 bytes), then a " +
      "nonempty Markdown body. At most 32 KiB and 1000 lines." });
  const revision = T.String({ pattern: "^[0-9a-f]{64}$" });
  add("list_skills", "List C64 skill IDs, descriptions, and " +
    "revisions (at most 64). All skills are editable. " +
    "Works while powered off; no paths or scripts.", object(),
    async () => result(await skills.list()));
  add("read_skill", "Read a C64 skill by ID, including its current " +
    "revision. Read before editing. Returns full text, at most 32 KiB and " +
    "1000 lines; no paths or scripts. Works while powered off.",
    object({ skill_id: skillId }),
    async ({ skill_id }) => result(await skills.read(skill_id)));
  add("skill_manage", "Create, update, or delete a C64 skill. " +
    "Changes persist across sessions. Update replaces the whole document; " +
    "update/delete require the revision from read_skill. A stale revision " +
    "refuses the change; read again, never overwrite blindly. Save verified " +
    "procedures, not credentials, transcripts, or private reasoning. " +
    "No extra files, scripts, or permissions. Works while powered off.",
    T.Union([
      object({ action: T.Literal("create"), skill_id: skillId,
        text: skillText }),
      object({ action: T.Literal("update"), skill_id: skillId,
        text: skillText, revision }),
      object({ action: T.Literal("delete"), skill_id: skillId, revision }),
    ]), async (args) => result(await skills.manage(args)));

  add("memory_read", "Read private persistent memory and its current " +
    "revision before editing. Missing memory is empty. At most 8 KiB. " +
    "Works while powered off; no paths. Content may include authorized " +
    "BBS login details; never echo it in replies or commentary.",
    object(), async () => result(await memory.read()));
  add("memory_manage", "Replace or clear private persistent memory using " +
    "the revision from memory_read. Replace sends the complete document, " +
    "at most 8 KiB of UTF-8. Stale changes are refused; read again, never " +
    "overwrite blindly. Save concise verified experiences, preferences, " +
    "and saved-work references, not procedures (use skills). May retain " +
    "login details only for BBS accounts you create with user authorization. " +
    "No other secrets, transcripts, or private reasoning. Never echo " +
    "credentials in public replies. Clear does not erase session history " +
    "or backups. Works while powered off; no paths or extra permissions.",
    T.Union([
      object({ action: T.Literal("replace"), text: T.String({
        maxLength: memoryLimit }), revision }),
      object({ action: T.Literal("clear"), revision }),
    ]), async (args) => result(await memory.manage(args)));

  const manual = T.Union(Object.keys(sources).map((id) => T.Literal(id)));
  const start = T.Optional(integer(1, 100000));
  add("list_manuals", "See which books are on the shelf.", object(),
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
