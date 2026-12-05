// Operator profile helpers. Stock Pi owns conversation/session lifecycles.
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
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

export async function modelRuntime(directory: string) {
  return ModelRuntime.create({
    authPath: join(directory, "auth.json"),
    modelsPath: join(directory, "models.json"),
    modelsStorePath: join(directory, "models-store.json"),
    allowModelNetwork: false,
  });
}
