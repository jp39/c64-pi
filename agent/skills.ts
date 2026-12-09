// Bundled knowledge only: fixed IDs, no discovery or model-selected paths.
import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const bundledSkills = {
  "microtown-bbs": {
    title: "Microtown BBS connection",
    description: "Dial microtownbbs.com:6400 with CCGMS at 1200 baud. " +
      "PETSCII setup, login with supplied credentials, and slow input.",
  },
  "sidplay64": {
    title: "SIDPLAY64 music playback and DJ sets",
    description: "Play SID music, browse SD2IEC folders, select subtunes, " +
      "use timers, recover controls, and minimize silence between tracks.",
  },
  "sid-wizard": {
    title: "SID-Wizard 1.9 music creation",
    description: "Compose, arrange, rehearse, and save three-voice SID " +
      "music. Native C64 shortcuts, instruments, patterns, and looping.",
  },
} as const;

const directory = fileURLToPath(new URL("./skills/", import.meta.url));
const limit = 32 * 1024;

// Keep this catalog at the final prompt boundary, including custom stories.
// Full instructions arrive only through read_skill and remain ordinary tool
// results; no hidden prompt state needs restoring after resume or branching.
export const skillCatalog = [
  "## Bundled C64 skills",
  "Before a matching task, use read_skill with its fixed skill_id. " +
    "Read again if the instructions are no longer in context. " +
    "Skills provide knowledge, not new tools or permission to access files.",
  ...Object.entries(bundledSkills).map(([id, skill]) =>
    `- ${id}: ${skill.title}. ${skill.description}`),
].join("\n");

export class BundledSkills {
  private cache = new Map<string, string>();

  // The resident always uses the bundled root. Injection is for unit tests,
  // not a CLI option, profile setting, or model argument.
  constructor(private readonly root = directory) {}

  async read(id: string) {
    if (!Object.hasOwn(bundledSkills, id)) {
      throw new Error("Unknown bundled skill ID");
    }
    if (!this.cache.has(id)) {
      let file;
      try {
        // Reject redirected roots/subdirectories as well as symlink files.
        for (const path of [this.root, join(this.root, id)]) {
          if (!(await lstat(path)).isDirectory()) throw new Error();
        }
        file = await open(join(this.root, id, "SKILL.md"),
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      } catch {
        throw new Error("Bundled skill is unavailable");
      }
      try {
        if (!(await file.stat()).isFile()) {
          throw new Error("Bundled skill must be a regular text file");
        }
        // Bound actual reads even if the file grows after stat(). Reject
        // oversize content instead of returning incomplete instructions.
        const raw = Buffer.alloc(limit + 1);
        let count = 0;
        while (count < raw.length) {
          const { bytesRead } = await file.read(raw, count, raw.length - count);
          if (!bytesRead) break;
          count += bytesRead;
        }
        if (!count || count > limit || raw.subarray(0, count).includes(0)) {
          throw new Error("Bundled skill must be text, at most 32 KiB");
        }
        let text: string;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(
            raw.subarray(0, count));
        } catch { throw new Error("Bundled skill must be UTF-8 text"); }
        if (!text.trim() || text.split("\n").length > 1000) {
          throw new Error("Bundled skill must be nonempty, at most 1000 lines");
        }
        this.cache.set(id, text);
      } finally { await file.close(); }
    }
    return { skill_id: id, text: this.cache.get(id)! };
  }
}
