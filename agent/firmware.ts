// Fixed operator assets. Model parameters never select ROM paths.
import { lstat } from "node:fs/promises";
import { join } from "node:path";

export type Firmware = "stock" | "jiffydos";
export class FirmwareSelectionError extends Error {}

export function isFirmware(value: unknown): value is Firmware {
  return value === "stock" || value === "jiffydos";
}

export async function availableFirmware(root: string): Promise<Firmware[]> {
  const files = [["JiffyDOS_C64.bin", 8192],
    ["JiffyDOS_1541-II.bin", 16384]] as const;
  try {
    for (const [name, size] of files) {
      const info = await lstat(join(root, "state/system/vice", name));
      if (!info.isFile() || info.size !== size) return ["stock"];
    }
    return ["stock", "jiffydos"];
  } catch { return ["stock"]; }
}
