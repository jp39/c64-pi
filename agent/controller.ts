// One-request Unix connections. No core calls and no automatic replay.
import { createConnection } from "node:net";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

export class RemoteError extends Error {}
export class CommandUncertain extends Error {
  constructor(readonly commandId: string) {
    super(`Outcome uncertain for command ${commandId}`);
  }
}
class AppliedFailure extends RemoteError {}
export type Metadata = Record<string, any>;
export interface Capture {
  metadata: Metadata;
  image: Buffer;
  images?: Buffer[];
  audio: Buffer;
}

function validTextRow(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const cells = Array.from(value);
  if (cells.length !== 40) return false;
  return cells.every((cell) => {
    const code = cell.codePointAt(0)!;
    // Printable ASCII and the symbol blocks emitted by the native mapper.
    // Exclude controls, surrogates, combining marks, and private-use text.
    return (code >= 0x20 && code <= 0x7e) ||
      [0x00a3, 0x03c0, 0x2190, 0x2191, 0x2713].includes(code) ||
      (code >= 0x2500 && code <= 0x259f) ||
      (code >= 0x25cb && code <= 0x25ff) ||
      (code >= 0x2660 && code <= 0x2666) ||
      (code >= 0x1fb00 && code <= 0x1fbff);
  });
}

export class Controller {
  private id = 0;
  constructor(readonly socketPath: string) {}

  // This transport is operator code, never a model-facing generic RPC tool.
  async request(op: string, args: Metadata = {}, signal?: AbortSignal)
    : Promise<Capture> {
    signal?.throwIfAborted();
    const id = ++this.id;
    const encoded = Buffer.from(JSON.stringify({
      ...args, version: 1, id, op,
    }) + "\n");
    const limit = op === "commentary" ? 65536 : 1024;
    if (encoded.length > limit) {
      throw new RangeError(`Request exceeds ${limit} B`);
    }

    return new Promise((resolve, reject) => {
      const socket = createConnection({ path: this.socketPath });
      const chunks: Buffer[] = [];
      let total = 0;
      let settled = false;
      const finish = (error?: Error, capture?: Capture) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        socket.destroy();
        if (error) reject(error);
        else resolve(capture!);
      };
      const abort = () => finish(new Error("Host request cancelled"));
      const timer = setTimeout(() => {
        finish(new Error("Host request timed out"));
      }, 4000);
      signal?.addEventListener("abort", abort, { once: true });
      socket.on("connect", () => socket.write(encoded));
      socket.on("error", () => finish(new Error("Host connection failed")));
      socket.on("close", () => {
        if (!settled) finish(new Error("Host connection closed"));
      });
      socket.on("data", (part: Buffer) => {
        total += part.length;
        if (total > 32 * 1024 ** 2 + 262148) {
          finish(new Error("Host response exceeds size limit"));
        } else chunks.push(part);
      });
      socket.on("end", () => {
        try {
          const bytes = Buffer.concat(chunks, total);
          if (bytes.length < 4) throw new Error("Missing host header");
          const length = bytes.readUInt32BE();
          if (!length || length > 262144 || bytes.length < length + 4) {
            throw new Error("Invalid host header length");
          }
          const metadata = JSON.parse(bytes.toString("utf8", 4, length + 4));
          // Older hosts reject unknown operations/fields before parsing
          // the ID. Report an upgrade, never replay the request.
          const feature = op === "screen_text" ? "screen text" :
            op === "observe" && args.history_ms !== undefined ?
              "frame history" : undefined;
          if (feature && metadata.version === 1 &&
              metadata.ok === false &&
              metadata.id === null && metadata.error === "InvalidRequest" &&
              metadata.image == null && metadata.audio == null &&
              bytes.length === length + 4) {
            throw new RemoteError("The running C64 host does not support " +
              `${feature}. Save your work, then restart with a new build.`);
          }
          if (metadata.version !== 1 || metadata.id !== id) {
            throw new Error("Mismatched host response");
          }
          if (metadata.ok !== true) {
            const code = metadata.error;
            if (metadata.ok !== false || typeof code !== "string" ||
                !/^[A-Za-z0-9_]{1,128}$/.test(code)) {
              throw new Error("Malformed host rejection");
            }
            if (op === "screen_text" && code === "UnrecognizedTextScreen") {
              throw new RemoteError(`${code}: Text recognition failed; ` +
                "the screen may be blank or use a custom font or graphics. " +
                'Observe with {"text":false} to inspect the screenshot.');
            }
            throw new RemoteError(code);
          }
          const series = metadata.images;
          if (series != null && (!Array.isArray(series) ||
              series.length < 1 || series.length > 16 ||
              metadata.image != null || !metadata.history)) {
            throw new Error("Invalid host image series");
          }
          let seriesBytes = 0;
          let previousTime = -1;
          let previousSequence = -1;
          for (const info of series ?? []) {
            if (!Number.isSafeInteger(info.byte_length) ||
                info.byte_length <= 0 || info.mime_type !== "image/png" ||
                !Number.isSafeInteger(info.captured_ns) ||
                info.captured_ns <= previousTime ||
                !Number.isSafeInteger(info.sequence) ||
                info.sequence <= previousSequence) {
              throw new Error("Invalid host image series metadata");
            }
            previousTime = info.captured_ns;
            previousSequence = info.sequence;
            seriesBytes += info.byte_length;
          }
          if (series != null &&
              (!Number.isSafeInteger(metadata.snapshot_ns) ||
               metadata.snapshot_ns < previousTime ||
               metadata.history.requested_ms !== args.history_ms ||
               metadata.history.requested_frames !== args.frames ||
               metadata.history.returned_frames !== series.length ||
               series.length > args.frames)) {
            throw new Error("Invalid host history metadata");
          }
          if (op === "observe" && args.history_ms !== undefined &&
              series == null) {
            throw new Error("Missing host image series");
          }
          const sizes = ["image", "audio"].map((name) => {
            const info = metadata[name];
            const size = info == null ? 0 : info.byte_length;
            if (!Number.isSafeInteger(size) || size < 0) {
              throw new Error("Invalid media size");
            }
            return size;
          });
          const [image, audio] = sizes;
          const start = length + 4;
          if (seriesBytes + image + audio > 32 * 1024 ** 2 ||
              bytes.length !== start + seriesBytes + image + audio) {
            throw new Error("Incomplete or trailing host media");
          }
          let offset = start;
          const images = series?.map((info: Metadata) => {
            const png = bytes.subarray(offset, offset + info.byte_length);
            offset += info.byte_length;
            return png;
          });
          finish(undefined, {
            metadata, image: bytes.subarray(offset, offset + image), images,
            audio: bytes.subarray(offset + image),
          });
        } catch (error) {
          finish(error instanceof Error ? error :
            new Error("Invalid response"));
        }
      });
      // Cover cancellation between the initial check and listener setup.
      if (signal?.aborted) abort();
    });
  }

  async observe(signal?: AbortSignal,
    history?: { history_ms: number; frames: number; audio?: boolean }) {
    return this.request("observe", history ?? { audio_ms: 0 }, signal);
  }

  async screenText(signal?: AbortSignal) {
    const { metadata, image, audio } = await this.request(
      "screen_text", {}, signal);
    const text = metadata.screen_text;
    if (text && text.encoding !== "unicode") {
      throw new RemoteError("The running C64 host does not support " +
        "Unicode screen text. Save your work, then restart with a new build.");
    }
    if (image.length || audio.length || !text ||
        !Array.isArray(text.rows) || text.rows.length !== 25 ||
        !text.rows.every(validTextRow)) {
      throw new Error("Invalid host text grid");
    }
    const counters = [text.captured_ns, text.sequence,
      metadata.snapshot_ns, metadata.epoch];
    if (counters.some((counter) =>
      !Number.isSafeInteger(counter) || counter < 0)) {
      throw new Error("Invalid host text metadata");
    }
    return { rows: text.rows as string[],
      captured_ns: text.captured_ns, sequence: text.sequence,
      snapshot_ns: metadata.snapshot_ns, epoch: metadata.epoch };
  }

  async status(signal?: AbortSignal) {
    return (await this.request("status", {}, signal)).metadata.state;
  }

  async commandStatus(commandId: string, signal?: AbortSignal) {
    return (await this.request("command_status", {
      command_id: commandId,
    }, signal)).metadata;
  }

  async command(op: string, args: Metadata = {}, signal?: AbortSignal,
    wait = true): Promise<Metadata> {
    const token = randomUUID().replaceAll("-", "");
    let receipt: Metadata;
    try {
      receipt = (await this.request(op, {
        ...args, command_id: token,
      }, signal)).metadata;
    } catch (error) {
      if (error instanceof RemoteError) throw error;
      throw new CommandUncertain(token);
    }
    if (!wait) return receipt;

    try {
      const deadline = performance.now() + 5000;
      while (performance.now() < deadline) {
        const result = await this.commandStatus(token, signal);
        if (result.command?.status === "failed") {
          if (result.command.error === "LabelPersistenceUncertain") {
            throw new CommandUncertain(token);
          }
          throw new AppliedFailure(result.command.error || "CommandFailed");
        }
        if (result.command?.status === "applied") return result;
        await sleep(20, undefined, { signal });
      }
      throw new Error("Application deadline expired");
    } catch (error) {
      if (error instanceof AppliedFailure) throw error;
      // UnknownCommand after acceptance is also uncertain, not a rejection.
      throw new CommandUncertain(token);
    }
  }

  async type(text: string, signal?: AbortSignal) {
    const receipt = await this.command("type", { text }, signal);
    const deadline = performance.now() + 90000;
    while (performance.now() < deadline) {
      if (!(await this.status(signal)).typing) return receipt;
      await sleep(40, undefined, { signal });
    }
    throw new Error("Typing deadline expired; inspect before repeating");
  }

  async neutralize() {
    for (const [op, args] of [
      ["keys", { release_all: true }],
      ["joystick", { port: 1, buttons: [] }],
      ["joystick", { port: 2, buttons: [] }],
    ] as const) {
      try { await this.command(op, args, undefined, false); }
      catch { /* Finite native deadlines remain the backup. */ }
    }
  }
}
