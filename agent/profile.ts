// Operator profile helpers. Stock Pi owns conversation/session lifecycles.
import { mkdir, lstat, open } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const defaultDir = () => join(
  process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "c64-resident/pi",
);
export const defaultPrompt = fileURLToPath(
  new URL("./prompts/garage.md", import.meta.url),
);

export const operatingPrompt = fileURLToPath(
  new URL("./prompts/operating.md", import.meta.url),
);

export async function prepareDirectory(directory: string) {
  const path = resolve(directory);
  if (path === join(homedir(), ".pi/agent")) {
    throw new Error("Choose a separate resident config directory");
  }
  await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path);
  if (!info.isDirectory() || (info.mode & 0o077)) {
    throw new Error("Resident config needs owner-only permissions");
  }
  for (const child of ["work", "sessions"]) {
    await mkdir(join(path, child), { recursive: true, mode: 0o700 });
  }
  return path;
}

// Compose standing rules, selected equipment, and the private append.
// No cwd discovery. Only a missing private append may be silently omitted.
export async function loadCharacterPrompt(path: string, directory: string,
  modem = false) {
  let character = `${await loadPrompt(path)}\n\n` +
    await loadPrompt(operatingPrompt);
  // Match the explicit launch option, not terminal disks or cached state.
  // Keep optional equipment guidance outside every base character story.
  if (modem) {
    const modemPath = fileURLToPath(new URL("./prompts/modem.md",
      import.meta.url));
    character += `\n\n${await loadPrompt(modemPath)}`;
  }
  let append: string;
  try { append = await loadPrompt(join(directory, "SYSTEM_APPEND.md")); }
  catch (error: any) {
    if (error.code === "ENOENT") return character;
    throw error;
  }
  return `${character}\n\n${append}`;
}

export async function loadPrompt(path: string) {
  const file = await open(path, "r");
  try {
    if (!(await file.stat()).isFile()) throw new Error("Prompt must be a file");
    const bytes = Buffer.alloc(65537);
    const { bytesRead } = await file.read(bytes);
    if (bytesRead > 65536) throw new Error("Prompt exceeds 64 KiB");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, bytesRead),
    );
    if (!text.trim()) throw new Error("Prompt must not be empty");
    return text;
  } finally { await file.close(); }
}
