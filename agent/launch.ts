// Only operator setup lives here. Stock Pi owns the interactive application.
import { spawn } from "node:child_process";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Controller } from "./controller.ts";
import { createTools } from "./tools.ts";
import { Bookshelf } from "./manuals.ts";
import { Skills } from "./skills.ts";
import { Memory } from "./memory.ts";
import { HostPower, prepareHost, type HostOptions } from "./host.ts";
import { isFirmware } from "./firmware.ts";
import { hostPaths } from "./paths.ts";
import { defaultDir, defaultPrompt, loadCharacterPrompt, prepareDirectory }
  from "./profile.ts";
import { diagnostic } from "./diagnostics.ts";
import { loadResidentConfig } from "./config.ts";

const root = resolve(import.meta.dirname, "..");
const fixed = new Set(["--session-dir", "--extension", "-e", "--tools", "-t",
  "--exclude-tools", "-xt", "--skill", "--prompt-template", "--theme",
  "--append-system-prompt", "--approve", "-a", "--interactive"]);
const values = new Set(["--agent-dir", "--socket", "--disks", "--storage-disks",
  "--manual-dir", "--system-prompt", "--task", "--seconds", "--max-turns",
  "--base-url", "--api", "--token-env", "--text-charset", "--history-ms",
  "--firmware", "--host-state-dir", "--system-dir"]);
const switches = new Set(["--attach", "--mute", "--borderless",
  "--commentary",
  "--no-keyboard-sound",
  "--no-joystick-sound", "--no-power-sound", "--no-thinking",
  "--show-thinking", "--ephemeral"]);

function split(argv: string[]) {
  const options = new Map<string, string>();
  const args: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const [name, inline] = argv[i].split(/=(.*)/s);
    if (name === "--disk-state") {
      throw new Error("--disk-state was removed. Migrate saved working " +
        "images into the host storage directory before using direct disks.");
    }
    if (fixed.has(name)) {
      throw new Error(`${name} is fixed by the C64 launcher`);
    }
    if (values.has(name)) {
      const value = inline ?? argv[++i];
      if (!value || value.startsWith("--")) {
        throw new Error(`${name} requires a value`);
      }
      options.set(name, value);
    } else if (switches.has(name)) options.set(name, "1");
    else args.push(argv[i]);
  }
  return { options, args };
}

function resumePrefix(options: Map<string, string>) {
  const args = ["./scripts/c64-pi"];
  // Reopen the same profile and machine. Do not replay a task or include
  // endpoint/auth options in terminal output.
  for (const flag of ["--agent-dir", "--socket", "--disks", "--storage-disks",
    "--manual-dir", "--system-prompt", "--text-charset",
    "--host-state-dir", "--system-dir"]) {
    const value = options.get(flag);
    if (value) args.push(flag, resolve(value));
  }
  for (const flag of ["--history-ms", "--firmware"]) {
    const value = options.get(flag);
    if (value) args.push(flag, value);
  }
  for (const flag of ["--attach", "--mute", "--borderless",
    "--commentary",
    "--no-keyboard-sound",
    "--no-joystick-sound", "--no-power-sound"]) {
    if (options.has(flag)) args.push(flag);
  }
  return args.map((arg) => /^[\w./-]+$/.test(arg) ? arg :
    "'" + arg.replaceAll("'", "'\\''") + "'").join(" ");
}

function budget(value: string | undefined, maximum: number) {
  if (value === undefined || value === "infinite") return Infinity;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > maximum) {
    throw new Error(`Run budget must be 1..${maximum}, or infinite`);
  }
  return count;
}

async function launch(argv: string[]) {
  const { options, args } = split(argv);
  const firmware = options.get("--firmware");
  if (firmware !== undefined && !isFirmware(firmware)) {
    throw new Error("--firmware must be stock or jiffydos");
  }
  const directory = await prepareDirectory(options.get("--agent-dir") ??
    defaultDir());
  for (const child of ["work", "sessions"]) {
    if (!(await lstat(join(directory, child))).isDirectory()) {
      throw new Error("Resident work/session directories cannot be symlinks");
    }
  }
  let promptPath = options.get("--system-prompt");
  if (!promptPath) {
    try { await lstat(join(directory, "SYSTEM.md"));
      promptPath = join(directory, "SYSTEM.md"); }
    catch (error: any) {
      if (error.code !== "ENOENT") throw error;
      promptPath = defaultPrompt;
    }
  }
  promptPath = resolve(promptPath);
  // Validate selected prompt files before Pi or host startup side effects.
  await loadCharacterPrompt(promptPath, directory);
  const seconds = budget(options.get("--seconds"), 86400);
  const turns = budget(options.get("--max-turns"), 1000);
  const paths = hostPaths();
  const stateDir = resolve(options.get("--host-state-dir") ?? paths.state);
  const systemDir = options.has("--system-dir") ?
    resolve(options.get("--system-dir")!) : undefined;
  const socket = resolve(options.get("--socket") ??
    join(stateDir, "host.sock"));
  const manuals = resolve(options.get("--manual-dir") ??
    join(root, "assets/bookshelf"));
  const controller = new Controller(socket);
  const historyMs = options.has("--history-ms") ?
    Number(options.get("--history-ms")) : 10000;
  if (!Number.isInteger(historyMs) || historyMs < 1 || historyMs > 30000) {
    throw new Error("--history-ms must be an integer from 1 to 30000");
  }
  const config = await loadResidentConfig(directory);
  const hostOptions: HostOptions = {
    binary: config.host?.binary,
    historyMs, stateDir, systemDir,
    attach: options.has("--attach"), mute: options.has("--mute"),
    borderless: options.has("--borderless"),
    commentary: options.has("--commentary"),
    keyboardSound: !options.has("--no-keyboard-sound"),
    joystickSound: !options.has("--no-joystick-sound"),
    powerSound: !options.has("--no-power-sound"),
    textCharset: options.has("--text-charset") ?
      resolve(options.get("--text-charset")!) : undefined,
    disks: resolve(options.get("--disks") ??
      join(root, "assets/disks/software")),
    storageDisks: resolve(options.get("--storage-disks") ??
      join(stateDir, "disks")),
  };
  const power = new HostPower(controller, hostOptions);
  const shelf = new Bookshelf(manuals);
  const tools = createTools(controller, shelf, () => {},
    new Skills(directory), new Memory(directory), power);
  const names = tools.map((tool) => tool.name);

  // Existing auth/models and UI preferences stay in this profile. Resource
  // discovery and automatic retries are deliberately fixed for the resident.
  const settingsPath = join(directory, "settings.json");
  let saved: Record<string, any> = {};
  try { saved = JSON.parse(await readFile(settingsPath, "utf8")); }
  catch (error: any) { if (error.code !== "ENOENT") throw error; }
  const settings = { quietStartup: true, hideThinkingBlock: false,
    theme: "c64", ...saved,
    packages: [], extensions: [], skills: [], prompts: [],
    defaultTools: names, enableAnalytics: false, cacheWarming: "off",
    retry: { enabled: false, provider: { maxRetries: 0, timeoutMs: 90000 } },
    transport: "sse" };
  if (options.has("--no-thinking")) settings.hideThinkingBlock = true;
  if (options.has("--show-thinking")) settings.hideThinkingBlock = false;
  await writeFile(settingsPath, JSON.stringify(settings, null, 2) + "\n",
    { mode: 0o600 });

  // Inherited coding-agent provider keys, endpoint overrides, debug logs,
  // runtime injection, and Pi profile variables must not configure this Pi.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/TOKEN|SECRET|PASSWORD|CREDENTIAL|API_KEY|PRIVATE_KEY|AUTHORIZATION/i
      .test(name) && !name.endsWith("_BASE_URL") &&
    !name.startsWith("PI_") && !name.startsWith("C64_") &&
    !["NODE_OPTIONS", "NODE_PATH"].includes(name)));
  Object.assign(env, { PI_OFFLINE: "1", C64_PI_PROFILE: directory,
    C64_HOST_SOCKET: socket, C64_MANUAL_DIR: manuals,
    C64_COMMENTARY: options.has("--commentary") ? "1" : "0",
    C64_HOST_OPTIONS: JSON.stringify(hostOptions),
    C64_SYSTEM_PROMPT: promptPath, C64_RESUME_COMMAND: resumePrefix(options),
    C64_VERBOSE: args.includes("--verbose") ?
      "1" : "0", C64_SECONDS: String(seconds), C64_MAX_TURNS: String(turns) });

  if (options.has("--base-url")) {
    const url = new URL(options.get("--base-url")!);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
      throw new Error("Use HTTPS or loopback HTTP, without URL secrets");
    }
    const index = args.indexOf("--model");
    const model = index >= 0 ? args[index + 1] :
      args.find((arg) => arg.startsWith("--model="))?.slice(8);
    if (!model) throw new Error("Compatible endpoints require --model");
    const api = options.get("--api") ?? "chat-completions";
    if (!["chat-completions", "responses"].includes(api)) {
      throw new Error("Unknown compatible API type");
    }
    const token = process.env[options.get("--token-env") ?? "OPENAI_API_KEY"];
    if (!token && !local) throw new Error("Set the API token environment");
    env.C64_COMPATIBLE = JSON.stringify({ model,
      baseUrl: url.toString().replace(/\/$/, ""), token: token ?? "local",
      api: api === "responses" ? "openai-responses" : "openai-completions" });
    args.push("--provider", "c64-compatible");
  }
  if (options.has("--ephemeral")) args.push("--no-session");
  if (options.has("--task")) args.push(options.get("--task")!);
  if (!process.stdin.isTTY && !args.some((arg) => arg.startsWith("--mode"))) {
    args.push("--print");
  }

  const informational = args.some((arg) =>
    ["--help", "-h", "--list-models", "--export"].includes(arg));
  const extension = join(root, "agent/c64-extension.ts");
  await import(extension); // Syntax/import failures must not silently drop it.
  if (!informational) {
    // Bring up video before Pi can begin inference. Existing RAM, disk,
    // firmware, and history are untouched; firmware applies only if off.
    const host = await prepareHost(controller, hostOptions, firmware);
    console.error("C64 power: on.");
    console.error(`C64 firmware: ${host.firmware}; ` +
      `${host.started ? "started" : "attached"}.`);
    console.error(`System prompt: ${promptPath}`);
  }
  // Keep discovery off; explicitly load bundled scenarios and palette.
  const theme = join(root, "agent/themes/c64.json");
  const restrictions = ["--agent-dir", directory, "--session-dir",
    join(directory, "sessions"), "--no-approve", "--no-context-files",
    "--no-extensions", "--no-mcp", "--no-skills", "--no-prompt-templates",
    "--prompt-template", join(root, "agent/scenarios"),
    "--no-themes", "--theme", theme, "--no-builtin-tools",
    "--extension", extension,
    "--system-prompt", promptPath, "--tools", names.join(",")];
  const executable = join(root,
    "node_modules/@earendil-works/pi-coding-agent/dist/cli.js");
  const exitHint = join(root, "agent/pi-exit-hint.mjs");
  // A separator or incomplete forwarded flag must not hide restrictions.
  const child = spawn(process.execPath,
    ["--import", exitHint, executable, ...restrictions, ...args], {
    cwd: join(directory, "work"), env, stdio: "inherit",
  });
  const interrupt = () => child.kill("SIGINT");
  const terminate = () => child.kill("SIGTERM");
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", terminate);
  try {
    return await new Promise<number>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => resolve(code ??
        (signal === "SIGINT" ? 130 : 143)));
    });
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", terminate);
  }
}

try {
  process.exitCode = await launch(process.argv.slice(2));
} catch (error) {
  console.error(diagnostic(error));
  process.exitCode = 1;
}
