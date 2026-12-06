// Real model-controlled power and session reuse, without real credentials.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, lstat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { apiFixture, type Call } from "./fixture.ts";
import { availableFirmware } from "../firmware.ts";

const root = resolve(import.meta.dirname, "../..");
await mkdir(join(root, "captures"), { recursive: true });
const output = await mkdtemp(join(root, "captures/power-"));
const socket = join(output, "host.sock");
const controller = new Controller(socket);
const call = (name: string, args: Record<string, unknown> = {}): Call =>
  ({ name, args });
const off = { state: "off", firmware: null,
  available_firmware: await availableFirmware(root) };
const on = { ...off, state: "on", firmware: "stock" };
const api = await apiFixture(async (body, turn) => {
  const results = body.messages.filter((m: any) => m.role === "tool")
    .map((m: any) => {
      const text = typeof m.content === "string" ? m.content :
        m.content.find((p: any) => p.type === "text").text;
      try { return JSON.parse(text); }
      catch { return { error: text }; } // Pi schema errors are plain text.
    });
  switch (turn) {
    case 1:
      await assert.rejects(lstat(socket), { code: "ENOENT" });
      return [call("power_status"), call("list_disks"), call("power_off"),
        call("power_on", { firmware: "stock" }),
        call("power_on", { firmware: "stock" })];
    case 2:
      assert.deepEqual(results, [
        off,
        { error: "The C64 is powered off. Use power_on first." },
        { state: "off", changed: false },
        { state: "on", changed: true, firmware: "stock" },
        { state: "on", changed: false, firmware: "stock" },
      ]);
      return [];
    case 3:
      return [call("power_on", { firmware: "stock" }), call("power_status")];
    case 4:
      assert.deepEqual(results, [
        { state: "on", changed: false, firmware: "stock" }, on]);
      return [];
    case 5:
      return [call("power_off"), call("power_off"), call("power_status"),
        call("status")];
    case 6:
      assert.deepEqual(results, [
        { state: "off", changed: true },
        { state: "off", changed: false },
        off,
        { error: "The C64 is powered off. Use power_on first." },
      ]);
      await assert.rejects(lstat(socket), { code: "ENOENT" });
      return [call("power_on", { firmware: "stock" }), call("power_status"),
        call("power_off")];
    case 7:
      assert.deepEqual(results.slice(-3), [
        { state: "on", changed: true, firmware: "stock" },
        on,
        { state: "off", changed: true },
      ]);
      return [];
    case 8:
      return [call("power_on", { firmware: "jiffydos" }),
        call("power_on", { firmware: "stock" }), call("power_on"),
        call("power_status")];
    case 9:
      assert.deepEqual(results[0],
        { state: "on", changed: true, firmware: "jiffydos" });
      assert.match(results[1].error, /Save work and explicitly power off/);
      assert.match(results[2].error, /firmware/);
      assert.deepEqual(results[3], { ...on, firmware: "jiffydos" });
      return [call("wait", { milliseconds: 3000 }),
        call("observe", { text: true })];
    case 10:
      assert.ok(results.at(-1).rows.some((row: string) =>
        row.includes("JIFFYDOS V6.01")));
      return [call("power_off")];
    case 11:
      assert.deepEqual(results.at(-1), { state: "off", changed: true });
      return [];
    default:
      assert.fail("Unexpected inference request");
  }
});

async function run(label: string, attach = false) {
  const args = ["--model", "fixture",
    "--base-url", api.url, "--token-env", "C64_FIXTURE_TOKEN",
    "--agent-dir", join(output, "config"), "--socket", socket,
    "--disks", join(output, "originals"),
    "--disk-state", join(output, "working"),
    "--mute", "--ephemeral", "--task", "Check the C64 power controls."];
  if (attach) args.push("--attach");
  const child = spawn("./scripts/c64-pi", args, { cwd: root,
    env: { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_AUDIODRIVER: "dummy",
      C64_FIXTURE_TOKEN: "fixture-secret" },
    stdio: ["ignore", "pipe", "pipe"] });
  let transcript = "";
  let diagnostic = "";
  child.stdout.on("data", (part) => { transcript += part; });
  child.stderr.on("data", (part) => { diagnostic += part; });
  const timer = setTimeout(() => child.kill("SIGKILL"), 30000);
  try {
    const [code] = await once(child, "close");
    await writeFile(join(output, `${label}.log`), diagnostic + transcript);
    assert.deepEqual(api.failures, []);
    assert.equal(code, 0, diagnostic + transcript);
    return diagnostic;
  } finally { clearTimeout(timer); }
}

try {
  assert.match(await run("start"), /C64 power: off\./);
  const initial = await controller.observe();
  const initialStatus = await controller.request("status");
  await sleep(500);
  const later = await controller.observe();
  assert.ok(later.metadata.image.sequence > initial.metadata.image.sequence,
    "Native host stopped when its launching resident exited");

  assert.match(await run("attach", true), /C64 power: on\./);
  const attached = await controller.request("status");
  assert.equal(attached.metadata.host_pid, initialStatus.metadata.host_pid);
  await assert.rejects(controller.request("power_off", {
    target_pid: attached.metadata.host_pid + 1,
  }), /HostChanged/);
  const reused = await controller.observe();
  assert.equal(reused.metadata.epoch, initial.metadata.epoch);
  assert.ok(reused.metadata.image.sequence > later.metadata.image.sequence);

  assert.match(await run("stop"), /C64 power: on\./);
  assert.equal(api.requests.length, 7);
  await assert.rejects(lstat(socket), { code: "ENOENT" });

  // Licensed ROMs are optional; stock acceptance never requires them.
  if (off.available_firmware.includes("jiffydos")) {
    await run("jiffydos");
    assert.equal(api.requests.length, 11);
    await assert.rejects(lstat(socket), { code: "ENOENT" });
  }
} finally {
  // Clean up this disposable host if a scripted assertion stopped the run.
  try {
    const { metadata } = await controller.request("status");
    await controller.request("power_off", { target_pid: metadata.host_pid });
  } catch { /* The host may already be gone. */ }
  await api.close();
}
console.log(`C64 power and session reuse passed: ${output}`);
