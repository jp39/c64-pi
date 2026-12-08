// A small curated bookshelf. No model URL, path, or download capability.
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";

const archive = "https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/";
const transcription =
  "Project 64 text transcription; some diagrams/symbols omitted";
export const sources = {
  "users-guide": {
    title: "Commodore 64 User's Guide",
    source: archive + "c64-manual.txt",
    scan: archive + "C64_Users_Guide.pdf", edition: transcription,
  },
  "programmers-reference": {
    title: "Commodore 64 Programmer's Reference Guide",
    source: archive + "c64-programmers-reference-guide.txt",
    scan: archive + "C64_Programmers_Reference_Guide.pdf",
    edition: transcription,
  },
  "turbo-macro-pro": {
    title: "Turbo Macro Pro: C64 Editor and Assembler",
    source: "https://turbo.style64.org/docs/table-of-contents",
    scan: "https://turbo.style64.org/docs/turbo-macro-pro-editor",
    edition: "STYLE web docs; C64 editor and TMPx syntax superset; " +
      "read portability limits; key symbols normalized",
  },
  "sid-wizard": {
    title: "SID-Wizard C64 User Manual",
    source: "SID-Wizard-1.97-sources-examples/" +
      "SID-Wizard-C64-UserManual.txt",
    scan: null,
    edition: "Short revised C64 text manual; heading version 1.9; " +
      "from the operator-provided 1.97 sources/examples package",
  },
  "bbs-directory": {
    title: "Commodore BBS Directory",
    source: "https://www.c64bbslist.com/", scan: null,
    edition: "Dated local snapshot of the C64 BBS List spreadsheet; " +
      "source verification dates/statuses are not live connection checks",
  },
  jiffydos: {
    title: "JiffyDOS User's Manual",
    // The publisher requests links to the main page, not PDF rehosting.
    source: "https://www.jiffydos.com/", scan: "https://www.jiffydos.com/",
    edition: "Version 6.01; local PDF text extraction, check symbols/listings",
  },
} as const;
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
        total_lines: lines, source: book.source,
        scan: book.scan, edition: book.edition,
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
}
