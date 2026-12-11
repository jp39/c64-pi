// Operator profile helpers. Stock Pi owns conversation/session lifecycles.
import { mkdir, lstat, open, realpath } from "node:fs/promises";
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
  let path = resolve(directory);
  const coding = join(homedir(), ".pi/agent");
  if (path === coding) {
    throw new Error("Choose a separate resident config directory");
  }
  await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path);
  if (!info.isDirectory() || (info.mode & 0o077)) {
    throw new Error("Resident config needs owner-only permissions");
  }
  // Parent links must not disguise the coding profile as a resident.
  path = await realpath(path);
  const codingPath = await realpath(coding).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return coding;
  });
  if (path === codingPath) {
    throw new Error("Choose a separate resident config directory");
  }
  for (const child of ["work", "sessions"]) {
    await mkdir(join(path, child), { recursive: true, mode: 0o700 });
  }
  return path;
}

// Compose the selected story, standing rules, and the private append.
// No cwd discovery. Only a missing private append may be silently omitted.
export async function loadCharacterPrompt(path: string, directory: string) {
  const character = `${await loadPrompt(path)}\n\n` +
    await loadPrompt(operatingPrompt);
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
