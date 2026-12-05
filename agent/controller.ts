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
  audio: Buffer;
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
    if (encoded.length > 1024) throw new RangeError("Request exceeds 1024 B");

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
          if (metadata.version !== 1 || metadata.id !== id) {
            throw new Error("Mismatched host response");
          }
          if (metadata.ok !== true) {
            const code = metadata.error;
            if (metadata.ok !== false || typeof code !== "string" ||
                !/^[A-Za-z0-9_]{1,128}$/.test(code)) {
              throw new Error("Malformed host rejection");
            }
            throw new RemoteError(code);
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
          if (image + audio > 32 * 1024 ** 2 ||
              bytes.length !== start + image + audio) {
            throw new Error("Incomplete or trailing host media");
          }
          finish(undefined, {
            metadata, image: bytes.subarray(start, start + image),
            audio: bytes.subarray(start + image),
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

  async observe(signal?: AbortSignal) {
    return this.request("observe", { audio_ms: 0 }, signal);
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
