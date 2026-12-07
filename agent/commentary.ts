// Public reply text only. Never inspect provider payloads or thinking blocks.
import type { AssistantMessageEvent } from "@earendil-works/pi-ai";
import { terminalText } from "./diagnostics.ts";

type Send = (text: string, signal: AbortSignal) => Promise<unknown>;

export class Commentary {
  private block = "";
  private text = "";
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

  update(event: AssistantMessageEvent) {
    if (event.type === "text_start") {
      this.block = "";
      this.text = "";
    } else if (event.type === "text_delta" || event.type === "text_end") {
      this.block = (event.type === "text_end" ? event.content :
        this.block + event.delta).slice(-4096);
      const safe = terminalText(this.block, 4096)
        .replace(/[\r\t\u0080-\u009f]/g, " ");
      // Keep a UTF-8 suffix within the existing 1024 B request envelope,
      // including worst-case JSON escaping. Never split a scalar value.
      const wellFormed = Buffer.from(safe).toString("utf8");
      const cells = Array.from(wellFormed).slice(-400);
      while (Buffer.byteLength(cells.join("")) > 400) cells.shift();
      const text = cells.join("");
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
      this.sending = this.send(this.text, this.abort.signal);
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
