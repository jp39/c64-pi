// Operator-only process launcher. Never exposed as a model tool.
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, lstat, mkdir, mkdtemp, open, writeFile }
  from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "./controller.ts";

export class HostStartError extends Error {}

export async function ensureHost(controller: Controller, options: {
  attach?: boolean; disks?: string; diskState?: string; mute?: boolean;
  root?: string; textCharset?: string;
} = {}) {
  // Probe without changing the existing computer, disks, or inputs.
  try {
    await controller.status();
    return { started: false };
  } catch { /* Start only if no host answers and no socket path exists. */ }
  if (options.attach) {
    throw new HostStartError("No responsive C64 host. Start one yourself " +
      "or omit --attach to start it automatically.");
  }
  try {
    await lstat(controller.socketPath);
    throw new HostStartError("The socket path already exists but no C64 " +
      "responds. It may be busy or stale; inspect it before removing it. " +
      "The launcher will not delete it or start a competing host.");
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }

  const root = options.root ?? resolve(import.meta.dirname, "..");
  const binary = join(root, "zig-out/bin/c64-host");
  try { await access(binary, constants.X_OK); }
  catch {
    throw new HostStartError("Build the C64 host first: " +
      "./scripts/zig build -Doptimize=ReleaseSafe");
  }
  const disks = resolve(options.disks ?? "disks");
  const working = resolve(options.diskState ?? "state/disks");
  await mkdir(disks, { recursive: true });
  await mkdir(dirname(controller.socketPath), { recursive: true, mode: 0o700 });
  await mkdir(join(root, "captures"), { recursive: true });
  const output = await mkdtemp(join(root, "captures/host-"));
  const logPath = join(output, "host.log");
  const log = await open(logPath, "wx", 0o600);
  const args = ["--socket", controller.socketPath, "--disks", disks,
    "--disk-state", working, "--output", output];
  if (options.mute) args.push("--mute");
  if (options.textCharset) {
    args.push("--text-charset", resolve(options.textCharset));
  }

  // File-backed stdio and a separate process group let the C64 survive the
  // resident's Ctrl+C/exit. Do not pass common credential variables onward.
  const env = Object.fromEntries(Object.entries(process.env).filter(
    ([name]) => !/TOKEN|SECRET|PASSWORD|CREDENTIAL|API_KEY/i.test(name),
  ));
  const child = spawn(binary, args, { cwd: root, env, detached: true,
    stdio: ["ignore", log.fd, log.fd] });
  let failed = false;
  let interrupted = false;
  let ready = false;
  const abort = new AbortController();
  const interrupt = () => { interrupted = true; abort.abort(); };
  child.once("error", () => { failed = true; abort.abort(); });
  child.once("exit", () => abort.abort());
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]);
  try {
    if (child.pid) await writeFile(join(output, "host.pid"), `${child.pid}\n`,
      { mode: 0o600 });
    while (!signal.aborted) {
      try {
        // Socket binding alone is not readiness: wait for actual video.
        const capture = await controller.observe(signal);
        if (capture.image.length) {
          ready = true;
          child.unref();
          return { started: true, pid: child.pid, log: logPath };
        }
      } catch { /* The core may not have published its first frame yet. */ }
      if (!signal.aborted) {
        await sleep(50, undefined, { signal }).catch(() => {});
      }
    }
    const reason = interrupted ? "Startup cancelled" :
      failed || child.exitCode !== null || child.signalCode !== null ?
        "C64 host exited during startup" : "C64 host startup timed out";
    throw new HostStartError(`${reason}. Inspect ${logPath}`);
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
    if (!ready && child.exitCode === null && child.signalCode === null) {
      // Only our incomplete launch may be stopped; never an attached host.
      child.kill("SIGTERM");
      const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
      timer.unref();
      child.once("exit", () => clearTimeout(timer));
    }
    await log.close();
  }
}
