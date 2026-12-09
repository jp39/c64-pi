// Launch and inspect only the resident's configured machine.
import { spawn } from "node:child_process";
import { lstat, mkdir, mkdtemp, open, writeFile }
  from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller, RemoteError } from "./controller.ts";
import { availableFirmware, isFirmware, FirmwareSelectionError,
  type Firmware } from "./firmware.ts";
import { hostPaths } from "./paths.ts";
import { resolveHostBinary } from "./config.ts";

export class HostStartError extends Error {}
export class HostPowerUncertain extends Error {}

// Match the host installation contract; attaching never needs local files.
export async function hostSystemDirectory(options: HostOptions = {}) {
  if (options.systemDir) return options.systemDir;
  try {
    const binary = await resolveHostBinary(options.binary);
    return resolve(dirname(binary), "../share/c64-host/system");
  } catch { return undefined; }
}

export interface HostOptions {
  attach?: boolean;
  disks?: string;
  storageDisks?: string;
  mute?: boolean;
  modem?: boolean;
  borderless?: boolean;
  commentary?: boolean;
  keyboardSound?: boolean;
  joystickSound?: boolean;
  powerSound?: boolean;
  root?: string;
  binary?: string;
  textCharset?: string;
  historyMs?: number;
  stateDir?: string;
  systemDir?: string;
}

async function socketAt(path: string) {
  try {
    return await lstat(path, { bigint: true });
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }
}

type SocketInfo = NonNullable<Awaited<ReturnType<typeof socketAt>>>;

function sameSocket(a: SocketInfo, b: SocketInfo | undefined) {
  return b?.isSocket() && a.ino === b.ino && a.dev === b.dev;
}

type Probe = { state: "off" | "unknown" } |
  { state: "on"; socket: SocketInfo; pid?: number;
    firmware: Firmware | "unknown" };

async function probe(controller: Controller, signal?: AbortSignal)
  : Promise<Probe> {
  signal?.throwIfAborted();
  try {
    const socket = await socketAt(controller.socketPath);
    if (!socket) return { state: "off" };
    if (socket.isSocket()) {
      const { metadata } = await controller.request("status", {}, signal);
      const after = await socketAt(controller.socketPath);
      if (metadata.state && sameSocket(socket, after)) {
        const pid = metadata.host_pid;
        return { state: "on", socket,
          firmware: isFirmware(metadata.firmware) ? metadata.firmware :
            "unknown",
          pid: Number.isSafeInteger(pid) && pid > 0 ? pid : undefined };
      }
    }
  } catch {
    signal?.throwIfAborted();
  }
  return { state: "unknown" };
}

export async function ensureHost(controller: Controller, firmware: Firmware,
  options: HostOptions = {}, requested?: AbortSignal) {
  if (!isFirmware(firmware)) {
    throw new FirmwareSelectionError("Choose stock or jiffydos explicitly.");
  }
  const current = await probe(controller, requested);
  if (current.state === "on") {
    if (current.firmware !== firmware) {
      throw new FirmwareSelectionError("C64 firmware is " +
        `${current.firmware}, not ${firmware}. Save work and ` +
        "explicitly power off before selecting another firmware. " +
        "The running machine was not changed.");
    }
    return { started: false, firmware: current.firmware };
  }
  if (current.state === "unknown") {
    throw new HostStartError("The socket path already exists or could not " +
      "be checked. Inspect it before starting a host.");
  }
  if (options.attach) {
    throw new HostStartError("No responsive C64 host. Start one yourself " +
      "or omit --attach to allow the resident to start it.");
  }

  if (options.historyMs !== undefined &&
      (!Number.isInteger(options.historyMs) || options.historyMs < 1 ||
       options.historyMs > 30000)) {
    throw new HostStartError("History retention must be 1..30000 ms");
  }
  const root = options.root ?? resolve(import.meta.dirname, "..");
  const paths = hostPaths();
  let system = await hostSystemDirectory(options);
  const state = options.stateDir ?? paths.state;
  if (!(await availableFirmware(system)).includes(firmware)) {
    throw new FirmwareSelectionError("JiffyDOS is unavailable. Have the " +
      "operator install the licensed C64 and 1541-II ROM pair. " +
      "No host was started; stock firmware was not substituted.");
  }
  const binary = await resolveHostBinary(options.binary).catch((error) => {
    throw new HostStartError(error.message);
  });
  system ??= resolve(dirname(binary), "../share/c64-host/system");
  const disks = resolve(options.disks ?? join(root, "assets/disks/software"));
  const storage = options.storageDisks ?? join(state, "disks");
  await mkdir(disks, { recursive: true });
  await mkdir(dirname(controller.socketPath), { recursive: true, mode: 0o700 });
  const logs = join(state, "hosts");
  await mkdir(logs, { recursive: true, mode: 0o700 });
  const output = await mkdtemp(join(logs, "host-"));
  const logPath = join(output, "host.log");
  const log = await open(logPath, "wx", 0o600);
  const args = ["--socket", controller.socketPath, "--disks", disks,
    "--storage-disks", storage,
    "--output", output, "--firmware", firmware,
    "--system-dir", system, "--save-dir", join(state, "saves")];
  if (options.mute) args.push("--mute");
  if (options.modem) args.push("--modem");
  if (options.borderless) args.push("--borderless");
  if (options.commentary) args.push("--commentary");
  if (options.keyboardSound === false) args.push("--no-keyboard-sound");
  if (options.joystickSound === false) args.push("--no-joystick-sound");
  if (options.powerSound === false) args.push("--no-power-sound");
  if (options.historyMs !== undefined) {
    args.push("--history-ms", String(options.historyMs));
  }
  if (options.textCharset) {
    args.push("--text-charset", resolve(options.textCharset));
  }

  // File-backed stdio and a separate process group let the C64 survive the
  // resident's Ctrl+C/exit. Do not pass common credential variables onward.
  const env = Object.fromEntries(Object.entries(process.env).filter(
    ([name]) => !name.startsWith("C64_") && !name.startsWith("PI_") &&
      !name.endsWith("_BASE_URL") &&
      !/TOKEN|SECRET|PASSWORD|CREDENTIAL|API_KEY|PRIVATE_KEY|AUTHORIZATION/i
        .test(name),
  ));
  if (requested?.aborted) {
    await log.close();
    requested.throwIfAborted();
  }
  const child = spawn(binary, args, { cwd: state, env, detached: true,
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
      { mode: 0o600 }).catch(() => {
      throw new HostPowerUncertain("Could not record the C64 startup. " +
        "Inspect the host before attempting another power command.");
    });
    while (!signal.aborted) {
      try {
        // Socket binding alone is not readiness: wait for actual video.
        const status = await probe(controller, signal);
        const capture = status.state === "on" && status.pid === child.pid ?
          await controller.observe(signal) : undefined;
        if (capture?.image.length && status.state === "on" &&
            sameSocket(status.socket, await socketAt(controller.socketPath))) {
          if (status.firmware !== firmware) {
            throw new HostPowerUncertain("The started host did not " +
              "confirm the selected firmware. Inspect the host and build " +
              "before another power command; no fallback is allowed.");
          }
          ready = true;
          child.unref();
          return { started: true, pid: child.pid, log: logPath, firmware };
        }
      } catch (error) {
        if (error instanceof HostPowerUncertain) throw error;
        // The core may not have published its first frame yet.
      }
      if (!signal.aborted) {
        await sleep(50, undefined, { signal }).catch(() => {});
      }
    }
    if (failed || child.exitCode !== null || child.signalCode !== null) {
      throw new HostStartError("C64 host exited during startup. " +
        `Inspect ${logPath}`);
    }
    const reason = interrupted ? "Startup interrupted" : "Startup timed out";
    throw new HostPowerUncertain(`${reason}; C64 power state is uncertain.`);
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

// Operator startup attaches without imposing a firmware choice on a live
// machine. For a fresh host, prefer available JiffyDOS before starting;
// never retry a failed launch with another profile.
export async function prepareHost(controller: Controller,
  options: HostOptions = {}, firmware?: Firmware, signal?: AbortSignal) {
  const current = await probe(controller, signal);
  if (current.state === "on") {
    return { started: false, firmware: current.firmware };
  }
  if (current.state === "unknown") {
    throw new HostStartError("C64 power state is unknown. Inspect the " +
      "process and socket before starting the resident; nothing changed.");
  }
  const available = await availableFirmware(
    await hostSystemDirectory(options));
  const selected = firmware ?? (available.includes("jiffydos") ?
    "jiffydos" : "stock");
  return ensureHost(controller, selected, options, signal);
}

// Model results expose fixed firmware names, never paths, PIDs or logs.
export class HostPower {
  constructor(private controller: Controller, private options: HostOptions) {}

  async status(signal?: AbortSignal) {
    const current = await probe(this.controller, signal);
    const system = await hostSystemDirectory(this.options);
    return { state: current.state,
      firmware: current.state === "on" ? current.firmware :
        current.state === "off" ? null : "unknown",
      available_firmware: await availableFirmware(system) };
  }

  async requireOn(signal?: AbortSignal) {
    const { state } = await probe(this.controller, signal);
    if (state === "off") {
      throw new RemoteError("The C64 is powered off. Use power_on first.");
    }
    if (state === "unknown") {
      throw new RemoteError("C64 power state is unknown. Inspect before use.");
    }
  }

  async on(firmware: Firmware, signal?: AbortSignal) {
    try {
      const result = await ensureHost(this.controller, firmware,
        this.options, signal);
      return { state: "on", changed: result.started,
        firmware: result.firmware };
    } catch (error) {
      if (error instanceof HostPowerUncertain) throw error;
      signal?.throwIfAborted();
      if (error instanceof FirmwareSelectionError) {
        throw new RemoteError(error.message);
      }
      if (this.options.attach) {
        throw new RemoteError("This resident is in attach-only mode.");
      }
      throw new RemoteError("C64 not started. Check power_status and " +
        "have the operator inspect the host or startup log.");
    }
  }

  async off(signal?: AbortSignal) {
    const current = await probe(this.controller, signal);
    if (current.state === "off") return { state: "off", changed: false };
    if (current.state !== "on" || !current.pid) {
      throw new RemoteError("Cannot verify a compatible running C64 host. " +
        "No shutdown requested.");
    }
    signal?.throwIfAborted();
    try {
      // Once dispatched, finish checking the outcome even if Pi is stopped.
      await this.controller.request("power_off", { target_pid: current.pid });
      const deadline = performance.now() + 10000;
      while (performance.now() < deadline) {
        const socket = await socketAt(this.controller.socketPath);
        if (!socket) return { state: "off", changed: true };
        if (!sameSocket(current.socket, socket)) break;
        await sleep(50);
      }
    } catch (error) {
      if (error instanceof RemoteError) throw error;
    }
    throw new HostPowerUncertain("C64 shutdown outcome uncertain. " +
      "Inspect the host before attempting another power command.");
  }
}
