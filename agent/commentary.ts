// Public reply text only. Never inspect provider payloads or thinking blocks.
import type { AssistantMessageEvent } from "@earendil-works/pi-ai";
import { terminalText } from "./diagnostics.ts";

export interface Caption {
  text: string;
  model: string;
  reply: number;
}
type Send = (caption: Caption, signal: AbortSignal) => Promise<unknown>;

// Bound by UTF-8 bytes, retaining the beginning without splitting a scalar.
function prefix(value: string, limit: number): string {
  let bytes = 0;
  let result = "";
  for (const cell of Buffer.from(value).toString("utf8")) {
    bytes += Buffer.byteLength(cell);
    if (bytes > limit) break;
    result += cell;
  }
  return result;
}

export class Commentary {
  private block = "";
  private text = "";
  private model = "";
  private reply = 0;
  private dirty = true;
  private busy = false;
  private sending: Promise<unknown> | undefined;
  private stopped = false;
  private abort = new AbortController();
  private timer: ReturnType<typeof setInterval>;

  constructor(private send: Send, private warn: () => void) {
    // Coalesce tokens without blocking inference or queuing every delta.
    this.timer = setInterval(() => { void this.flush(); }, 250);
    this.timer.unref();
  }

  update(event: AssistantMessageEvent, model = "") {
    if (event.type === "text_start") {
      this.block = "";
      this.text = "";
      this.model = prefix(terminalText(model, 512)
        .replace(/[\r\n\t\u0080-\u009f]/g, " "), 128);
      this.reply++;
      this.dirty = true;
    } else if (event.type === "text_delta" || event.type === "text_end") {
      this.block = (event.type === "text_end" ? event.content :
        this.block + event.delta).slice(0, 16384);
      const safe = terminalText(this.block, 16384)
        .replace(/[\r\t\u0080-\u009f]/g, " ");
      // A bounded prefix preserves page one. The 64 KiB display envelope
      // accommodates worst-case JSON escaping and model metadata.
      const text = Buffer.byteLength(safe) > 8192 ?
        prefix(safe, 8189) + "…" : prefix(safe, 8192);
      if (text !== this.text) {
        this.text = text;
        this.dirty = true;
      }
    }
  }

  async flush() {
    if (this.stopped || this.busy || !this.dirty) return;
    this.busy = true;
    this.dirty = false;
    try {
      this.sending = this.send({ text: this.text, model: this.model,
        reply: this.reply }, this.abort.signal);
      await this.sending;
    } catch {
      if (!this.stopped) {
        // Cosmetic transport failure is visible, but never a native-command
        // failure. Do not retry an uncertain display update silently.
        this.close();
        this.warn();
      }
    } finally {
      this.busy = false;
      this.sending = undefined;
    }
  }

  // At settlement only, preserve a short final reply even when the stream
  // finished before the batching timer fired. Native release runs first.
  async drain() {
    await this.sending?.catch(() => {});
    await this.flush();
  }

  close() {
    this.stopped = true;
    clearInterval(this.timer);
    this.abort.abort();
  }
}
