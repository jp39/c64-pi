// Framework-neutral, operator-owned resident configuration.
import { constants } from "node:fs";
import { access, open, realpath, stat } from "node:fs/promises";
import { delimiter, isAbsolute, join } from "node:path";

export interface ResidentConfig {
  host?: { binary?: string };
}

export async function loadResidentConfig(directory: string)
  : Promise<ResidentConfig> {
  let file;
  try {
    file = await open(join(directory, "resident.json"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error: any) {
    if (error.code === "ENOENT") return {};
    throw new Error("Cannot open resident.json as a regular config file");
  }
  try {
    if (!(await file.stat()).isFile()) throw new Error("Not a regular file");
    const buffer = Buffer.alloc(65537);
    const { bytesRead } = await file.read(buffer);
    if (bytesRead > 65536) throw new Error("Config exceeds 64 KiB");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      buffer.subarray(0, bytesRead));
    const config = JSON.parse(text);
    if (!config || typeof config !== "object" || Array.isArray(config)) {
      throw new Error("Expected an object");
    }
    if (config.host !== undefined) {
      if (!config.host || typeof config.host !== "object" ||
          Array.isArray(config.host)) throw new Error("host must be an object");
      const binary = config.host.binary;
      if (binary !== undefined && (typeof binary !== "string" ||
          !binary.trim() || binary.includes("\0") || !isAbsolute(binary))) {
        throw new Error("host.binary must be an absolute executable path");
      }
    }
    return config;
  } catch (error: any) {
    throw new Error(`Invalid resident.json: ${error.message}`);
  } finally { await file.close(); }
}

export async function resolveHostBinary(configured?: string,
  searchPath = process.env.PATH ?? "") {
  const usable = async (path: string) => {
    try {
      if (!(await stat(path)).isFile()) return false;
      await access(path, constants.X_OK);
      return true;
    } catch { return false; }
  };
  if (configured !== undefined) {
    if (!isAbsolute(configured) || configured.includes("\0") ||
        !await usable(configured)) {
      throw new Error("Configured host.binary is not an executable file");
    }
    return realpath(configured);
  }
  // Empty/relative PATH components must not select code from Pi's cwd.
  for (const directory of searchPath.split(delimiter)) {
    if (!isAbsolute(directory)) continue;
    const path = join(directory, "c64-host");
    if (await usable(path)) return realpath(path);
  }
  throw new Error("Install c64-host on PATH or set host.binary in " +
    "the resident profile's resident.json");
}
