// Real native startup/reuse through the CLI; scripted inference, no account.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { apiFixture } from "./fixture.ts";

const root = resolve(import.meta.dirname, "../..");
await mkdir(join(root, "captures"), { recursive: true });
const output = await mkdtemp(join(root, "captures/auto-"));
const socket = join(output, "host.sock");
const controller = new Controller(socket);
const api = await apiFixture(() => []);
let pid: number | undefined;

async function run(attach = false) {
  const args = ["--import", "tsx", "agent/cli.ts", "run", "--model", "fixture",
    "--base-url", api.url, "--token-env", "C64_FIXTURE_TOKEN",
    "--agent-dir", join(output, "config"), "--socket", socket,
    "--disks", join(output, "originals"),
    "--disk-state", join(output, "working"),
    "--mute", "--ephemeral", "--task", "Look at the computer."];
  if (attach) args.push("--attach");
  const child = spawn(process.execPath, args, { cwd: root,
    env: { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_AUDIODRIVER: "dummy",
      C64_FIXTURE_TOKEN: "fixture-secret" },
    stdio: ["ignore", "pipe", "pipe"] });
  let transcript = "";
  let diagnostic = "";
  child.stdout.on("data", (part) => { transcript += part; });
  child.stderr.on("data", (part) => {
    diagnostic += part;
    const match = /^Started C64 host \(PID (\d+)\)/m.exec(diagnostic);
    if (match) pid = Number(match[1]);
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), 30000);
  try {
    const [code] = await once(child, "close");
    await writeFile(join(output, attach ? "attach.log" : "start.log"),
      diagnostic + transcript);
    assert.equal(code, 0, diagnostic + transcript);
    return diagnostic;
  } finally { clearTimeout(timer); }
}

try {
  assert.match(await run(), /Started C64 host/);
  assert.ok(pid, "CLI did not report its native process");
  const initial = await controller.observe();
  await sleep(500);
  const later = await controller.observe();
  assert.ok(later.metadata.image.sequence > initial.metadata.image.sequence,
    "Native host stopped when its launching resident exited");

  const firstPid = pid;
  assert.match(await run(true), /Connected to the running C64 host/);
  assert.equal(pid, firstPid);
  const reused = await controller.observe();
  assert.equal(reused.metadata.epoch, initial.metadata.epoch);
  assert.ok(reused.metadata.image.sequence > later.metadata.image.sequence);
  assert.deepEqual(api.failures, []);
  assert.equal(api.requests.length, 2);
} finally {
  if (pid) process.kill(pid, "SIGTERM");
  await api.close();
}
console.log(`Automatic C64 startup/reuse passed: ${output}`);
