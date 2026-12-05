// Operator utilities plus a direct handoff to the isolated stock Pi launcher.
import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { open, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { Bookshelf, sources, type ManualId } from "./manuals.ts";
import { accountModels } from "./catalog.ts";
import { diagnostic } from "./diagnostics.ts";
import { defaultDir, modelRuntime, prepareDirectory } from "./profile.ts";
import { launch } from "./launch.ts";

class UsageError extends Error {}
const help = `C64 resident (stock Pi)
  npm run agent -- run [Pi options] [prompt]
  ./scripts/c64-pi [Pi options] [prompt]
  npm run agent -- login|logout [--provider openai]
  npm run agent -- models [--provider openai]
  npm run agent -- manuals list|fetch [users-guide|programmers-reference]

Run opens stock Pi's editor. Use --continue for latest, --resume for the
picker, --session ID for a specific conversation, and --print for one shot.
Use ./scripts/c64-pi --help for Pi's full options.

Launcher options: --agent-dir DIR, --socket PATH, --attach, --disks DIR,
--disk-state DIR, --mute, --manual-dir DIR, --system-prompt FILE.
--verbose shows C64 tool calls/results. --no-thinking hides thinking.
Optional --seconds N / --max-turns N are per-task limits (default infinite).
--task TEXT remains accepted; in a terminal it starts a task and keeps Pi open.
Config, auth, sessions, resources, and model tools are isolated from coding Pi.
`;

export async function installationId(dir: string) {
  let device: string;
  try { device = await readFile(join(dir, "device-id"), "utf8"); }
  catch (error: any) {
    if (error.code !== "ENOENT") throw error;
    device = randomUUID();
    const file = await open(join(dir, "device-id"), "wx", 0o600);
    try { await file.writeFile(device); } finally { await file.close(); }
  }
  // Pi expects a bare UUID and adds urn:uuid: itself. Accept the old local
  // format without changing the installation's identity or touching tokens.
  const uuid = device.trim().replace(/^urn:uuid:/i, "");
  const pattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!pattern.test(uuid)) {
    throw new UsageError("Invalid resident device-id: expected a UUID");
  }
  return uuid;
}

async function login(runtime: ModelRuntime, provider: string, dir: string) {
  if (!process.stdin.isTTY) throw new UsageError("Run login in a terminal");
  if (!runtime.getProvider(provider)?.auth.oauth) {
    throw new UsageError("Provider does not offer a Pi OAuth login");
  }
  const device = await installationId(dir);
  const abort = new AbortController();
  const interrupt = () => abort.abort();
  process.once("SIGINT", interrupt);
  let muted = false;
  const output = new Writable({ write(chunk, _encoding, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  } });
  const terminal = createInterface({ input: process.stdin, output,
    terminal: true });
  try {
    await runtime.login(provider, "oauth", {
      signal: abort.signal,
      async prompt(prompt) {
        if (prompt.type === "select") {
          for (const option of prompt.options) {
            console.log(`${option.id}: ${option.label}`);
          }
        }
        const answer = terminal.question(prompt.message + " ", {
          signal: prompt.signal ?? abort.signal,
        });
        muted = prompt.type === "secret" || prompt.type === "manual_code";
        try { return await answer; }
        finally { muted = false; console.log(); }
      },
      notify(event) {
        if (event.type === "auth_url") {
          const url = new URL(event.url);
          for (const key of ["id_token_hint", "id_token", "access_token",
            "refresh_token"]) url.searchParams.delete(key);
          // Omitting the optional ID-token hint keeps printed URLs token-free.
          console.log("Continue in your browser:\n" + url.toString());
        } else if (event.type === "device_code") {
          console.log(event.verificationUri, "Code:", event.userCode);
        } else if (event.type === "info" || event.type === "progress") {
          console.log(event.message);
        }
      },
    }, { agentName: "C64 Resident", getDeviceId: () => device });
    console.log("Signed in to the resident's separate Pi configuration.");
  } finally {
    terminal.close();
    process.removeListener("SIGINT", interrupt);
    await runtime.settleCredentialWrites();
  }
}

export async function main(argv = process.argv.slice(2)) {
  let stage = "arguments";
  let runtime: ModelRuntime | undefined;
  try {
    if (argv[0] === "run") {
      stage = "stock Pi startup";
      return await launch(argv.slice(1));
    }
    const { values: flags, positionals } = parseArgs({ args: argv,
      allowPositionals: true, options: {
        help: { type: "boolean" }, "agent-dir": { type: "string" },
        provider: { type: "string" }, "manual-dir": { type: "string" },
      } });
    if (flags.help || !positionals.length) { console.log(help); return 0; }
    const [command, action, id] = positionals;
    const shelf = new Bookshelf(resolve(
      flags["manual-dir"] ?? "state/manuals"));
    if (command === "manuals") {
      stage = "manuals";
      if (action === "fetch" && Object.hasOwn(sources, id ?? "")) {
        console.error("Historical manuals retain their copyright. " +
          "Check archive terms before use/redistribution.");
        await shelf.fetch(id as ManualId);
      } else if (action !== "list") throw new UsageError("Choose a manual ID");
      console.log(JSON.stringify(await shelf.list(), null, 2));
      return 0;
    }
    if (!["login", "logout", "models"].includes(command)) {
      throw new UsageError("Unknown command; use --help");
    }
    const directory = await prepareDirectory(
      flags["agent-dir"] ?? defaultDir());
    const provider = flags.provider ?? "openai";
    runtime = await modelRuntime(directory);
    stage = command;
    if (command === "login") await login(runtime, provider, directory);
    else if (command === "logout") {
      await runtime.logout(provider);
      console.log("Signed out of this resident configuration.");
    } else if (provider === "openai" && runtime.isUsingOAuth(provider)) {
      console.error("Live account catalog, " +
        "filtered to SDK image-capable models.");
      const catalog = await accountModels(runtime);
      console.log(JSON.stringify(catalog.filter((model) =>
        runtime!.getModel(provider, model.id)?.input.includes("image")),
      null, 2));
    } else {
      console.error("SDK catalog, not verified account entitlement.");
      const result = await runtime.refresh({ providers: [provider],
        allowNetwork: true, force: true, signal: AbortSignal.timeout(30000) });
      if (result.errors.has(provider)) throw new Error("Catalog unavailable");
      console.log(JSON.stringify((await runtime.getAvailable(provider))
        .filter((model) => model.input.includes("image"))
        .map(({ id, name }) => ({ id, name })), null, 2));
    }
    return 0;
  } catch (error) {
    if (stage === "arguments" && error instanceof Error) {
      console.error(error.message);
      if (argv.includes("--provided")) {
        console.error("Use --provider, not --provided.");
      }
      console.error("Use npm run agent -- --help for options.");
    } else console.error(`Failed during ${stage}: ${diagnostic(error)}`);
    return 1;
  } finally { await runtime?.settleCredentialWrites(); }
}

if (process.argv[1] &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
