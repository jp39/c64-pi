// Launcher startup, model-controlled power, and reuse without credentials.
import assert from "node:assert/strict";
import { resolveHostBinary } from "../config.ts";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, writeFile, lstat }
  from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { apiFixture, type Call } from "./fixture.ts";
import { availableFirmware, type Firmware } from "../firmware.ts";
import { hostSystemDirectory } from "../host.ts";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "../..");
const output = await mkdtemp(join(tmpdir(), "c64-power-"));
const system = join(output, "system");
await mkdir(join(system, "vice"), { recursive: true });
const installedSystem = (await hostSystemDirectory())!;
if ((await availableFirmware(installedSystem)).includes("jiffydos")) {
  for (const name of ["JiffyDOS_C64.bin", "JiffyDOS_1541-II.bin"]) {
    await copyFile(join(installedSystem, "vice", name),
      join(system, "vice", name));
  }
}
const profile = join(output, "config");
await mkdir(profile, { mode: 0o700 });
await writeFile(join(profile, "resident.json"), JSON.stringify({
  host: { binary: await resolveHostBinary() },
}));
const socket = join(output, "host.sock");
const controller = new Controller(socket);
const call = (name: string, args: Record<string, unknown> = {}): Call =>
  ({ name, args });
const off = { state: "off", firmware: null,
  available_firmware: await availableFirmware(system) };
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
      assert.equal((await controller.request("status")).metadata.firmware,
        "stock");
      assert.ok((await controller.observe()).image.length);
      return [call("power_status"), call("list_disks"),
        call("power_on", { firmware: "stock" }),
        call("power_on", { firmware: "stock" })];
    case 2:
      assert.equal(results[1].length, 6);
      assert.ok(results[1].every((disk: any) =>
        Object.keys(disk).sort().join(",") === "id,label" &&
        disk.label === null));
      assert.deepEqual(results, [
        on,
        results[1],
        { state: "on", changed: false, firmware: "stock" },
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
      assert.equal((await controller.request("status")).metadata.firmware,
        "jiffydos");
      assert.ok((await controller.observe()).image.length);
      return [call("power_on", { firmware: "jiffydos" }),
        call("power_on", { firmware: "stock" }), call("power_on"),
        call("power_status")];
    case 9:
      assert.deepEqual(results[0],
        { state: "on", changed: false, firmware: "jiffydos" });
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

async function run(label: string, attach = false,
  firmware?: Firmware, expectedCode = 0) {
  const args = ["--model", "fixture",
    "--base-url", api.url, "--token-env", "C64_FIXTURE_TOKEN",
    "--agent-dir", join(output, "config"), "--socket", socket,
    "--disks", join(output, "disks"),
    "--host-state-dir", join(output, "state"),
    "--system-dir", system,
    "--mute", "--ephemeral", "--task", "Check the C64 power controls."];
  if (attach) args.push("--attach");
  if (firmware) args.push("--firmware", firmware);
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
    assert.equal(code, expectedCode, diagnostic + transcript);
    return diagnostic;
  } finally { clearTimeout(timer); }
}

try {
  assert.match(await run("attach-off", true, undefined, 1),
    /No responsive C64 host/);
  assert.equal(api.requests.length, 0);
  assert.match(await run("start", false, "stock"),
    /C64 firmware: stock; started\./);
  const initial = await controller.observe();
  const initialStatus = await controller.request("status");
  await sleep(500);
  const later = await controller.observe();
  assert.ok(later.metadata.image.sequence > initial.metadata.image.sequence,
    "Native host stopped when its launching resident exited");

  assert.match(await run("attach", true, "jiffydos"),
    /C64 firmware: stock; attached\./);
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
    assert.match(await run("jiffydos"),
      /C64 firmware: jiffydos; started\./);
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
