// A small curated bookshelf. No model URL, path, or download capability.
import { constants } from "node:fs";
import { open, mkdir, link, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export const archive = "https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/";
export const sources = {
  "users-guide": {
    title: "Commodore 64 User's Guide", text: "c64-manual.txt",
    scan: "C64_Users_Guide.pdf",
  },
  "programmers-reference": {
    title: "Commodore 64 Programmer's Reference Guide",
    text: "c64-programmers-reference-guide.txt",
    scan: "C64_Programmers_Reference_Guide.pdf",
  },
} as const;
export type ManualId = keyof typeof sources;
const limit = 2 * 1024 ** 2;

export class Bookshelf {
  private cache = new Map<string, string[]>();
  constructor(readonly directory: string) {}

  filename(id: string) {
    if (!Object.hasOwn(sources, id)) throw new Error("Unknown manual ID");
    return join(this.directory, `${id}.txt`);
  }

  private decode(raw: Buffer) {
    if (!raw.length || raw.length > limit || raw.includes(0)) {
      throw new Error("Manual must be nonempty text, at most 2 MiB");
    }
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(raw); }
    catch { text = raw.toString("latin1"); }
    if (!text.trim() || /^\s*(<!doctype html|<html|%pdf)/i.test(text)) {
      throw new Error("Expected a manual text transcription");
    }
    const lines = text.split(/\r\n|[\n\r\f]/);
    if (lines.at(-1) === "") lines.pop();
    return lines;
  }

  async lines(id: string) {
    const path = this.filename(id);
    if (!this.cache.has(id)) {
      const flags = constants.O_RDONLY | constants.O_NOFOLLOW |
        constants.O_NONBLOCK;
      let file;
      try { file = await open(path, flags); }
      catch { throw new Error("That book is not available on the shelf"); }
      try {
        if (!(await file.stat()).isFile()) {
          throw new Error("Manual must be a regular text file");
        }
        const raw = Buffer.alloc(limit + 1);
        let count = 0;
        while (count < raw.length) {
          const { bytesRead } = await file.read(raw, count, raw.length - count);
          if (!bytesRead) break;
          count += bytesRead;
        }
        this.cache.set(id, this.decode(raw.subarray(0, count)));
      } finally { await file.close(); }
    }
    return this.cache.get(id)!;
  }

  async list() {
    return Promise.all(Object.entries(sources).map(async ([id, book]) => {
      let lines: number | undefined;
      try { lines = (await this.lines(id)).length; }
      catch { /* Missing book. */ }
      return {
        id, title: book.title, available: lines !== undefined,
        total_lines: lines, source: archive + book.text,
        scan: archive + book.scan,
        edition: "Project 64 text transcription; some diagrams/symbols omitted",
      };
    }));
  }

  async read(id: string, start = 1, count = 60) {
    const lines = await this.lines(id);
    if (!Number.isInteger(start) || start < 1 || start > lines.length ||
        !Number.isInteger(count) || count < 1 || count > 120) {
      throw new Error("Invalid manual line range");
    }
    const selected = lines.slice(start - 1, start - 1 + count);
    const text = selected.join("\n");
    return {
      manual_id: id, start_line: start, end_line: start + selected.length - 1,
      total_lines: lines.length, text: text.slice(0, 12000),
      truncated: text.length > 12000,
    };
  }

  async search(id: string, query: string, start = 1) {
    if (!query.trim() || query.length > 120) throw new Error("Invalid query");
    const lines = await this.lines(id);
    if (!Number.isInteger(start) || start < 1 || start > lines.length) {
      throw new Error("Invalid search start line");
    }
    const fold = (text: string) =>
      text.toLowerCase().trim().replace(/\s+/g, " ");
    const matches = [];
    for (let n = start - 1; n < lines.length && matches.length < 10; n++) {
      if (fold(lines[n]).includes(fold(query))) {
        matches.push({ line: n + 1, text: lines[n].slice(0, 320) });
      }
    }
    const next = matches.at(-1)?.line;
    return {
      manual_id: id, matches, total_lines: lines.length,
      next_start_line: next && next < lines.length ? next + 1 : null,
    };
  }

  async fetch(id: ManualId) {
    const destination = this.filename(id);
    const response = await fetch(archive + sources[id].text, {
      redirect: "error", signal: AbortSignal.timeout(30000),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Manual download failed: HTTP ${response.status}`);
    }
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > limit) throw new Error("Manual exceeds 2 MiB");
        chunks.push(Buffer.from(chunk));
      }
    } finally { if (!response.body.locked) await response.body.cancel(); }
    const raw = Buffer.concat(chunks);
    this.decode(raw);
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = join(this.directory, `.manual-${randomUUID()}`);
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(raw);
      await file.sync();
      await file.close();
      // Publish without clobbering any existing file or symlink.
      await link(temporary, destination);
      this.cache.delete(id);
    } finally {
      await file.close();
      await unlink(temporary);
    }
  }
}
