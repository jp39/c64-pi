import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink, readFile }
  from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { ensureHost, HostPower, prepareHost } from "../host.ts";
import { png } from "./fixture.ts";
import { availableFirmware } from "../firmware.ts";

async function directory(t: any) {
  const root = await mkdtemp(join(tmpdir(), "c64-launch-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "zig-out/bin"), { recursive: true });
  return root;
}

function configuration(root: string) {
  return { root, binary: join(root, "zig-out/bin/c64-host"),
    systemDir: root, stateDir: join(root, "runtime") };
}

test("attach-only and missing binary never start a process", async (t) => {
  const root = await directory(t);
  const controller = new Controller(join(root, "host.sock"));

  await assert.rejects(ensureHost(controller, "stock", { attach: true }),
    /omit --attach/);
  await assert.rejects(ensureHost(controller, "stock", configuration(root)),
    /host.binary/);
  await assert.rejects(prepareHost(controller, {
    ...configuration(root), attach: true,
  }), /omit --attach/);
  await assert.rejects(prepareHost(controller, configuration(root)),
    /host.binary/);
});

test("JiffyDOS requires a complete regular ROM pair without fallback",
  async (t) => {
    const root = await directory(t);
    const power = new HostPower(new Controller(join(root, "host.sock")),
      configuration(root));
    assert.deepEqual(await availableFirmware(root), ["stock"]);
    await assert.rejects(power.on("jiffydos"), /unavailable/);

    const roms = join(root, "vice");
    await mkdir(roms, { recursive: true });
    await writeFile(join(roms, "JiffyDOS_C64.bin"), Buffer.alloc(8192));
    assert.deepEqual(await availableFirmware(root), ["stock"]);
    await writeFile(join(roms, "JiffyDOS_1541-II.bin"), Buffer.alloc(16384));
    assert.deepEqual(await availableFirmware(root), ["stock", "jiffydos"]);

    await writeFile(join(roms, "JiffyDOS_C64.bin"), Buffer.alloc(1));
    assert.deepEqual(await availableFirmware(root), ["stock"]);
    await rm(join(roms, "JiffyDOS_C64.bin"));
    await writeFile(join(roms, "other.bin"), Buffer.alloc(8192));
    await symlink(join(roms, "other.bin"), join(roms, "JiffyDOS_C64.bin"));
    assert.deepEqual(await availableFirmware(root), ["stock"]);
    await assert.rejects(power.on("jiffydos"), /unavailable/);
  });

test("occupied socket paths and symlinks are never removed", async (t) => {
  const root = await directory(t);
  const target = join(root, "keep-me");
  const path = join(root, "host.sock");
  await writeFile(target, "precious");
  await symlink(target, path);

  const controller = new Controller(path);
  const power = new HostPower(controller, configuration(root));
  await assert.rejects(ensureHost(controller, "stock", configuration(root)),
    /already exists/);
  await assert.rejects(prepareHost(controller, configuration(root)),
    /power state is unknown/);
  assert.deepEqual(await power.status(), { state: "unknown",
    firmware: "unknown",
    available_firmware: ["stock"] });
  await assert.rejects(power.off(), /No shutdown requested/);
  assert.equal(await readFile(target, "utf8"), "precious");
});

const startupCases = [
  { label: "stock without ROMs", roms: false, requested: undefined,
    expected: "stock" },
  { label: "JiffyDOS when available", roms: true, requested: undefined,
    expected: "jiffydos" },
  { label: "explicit stock with ROMs", roms: true, requested: "stock",
    expected: "stock" },
] as const;
for (const selection of startupCases) {
  test(`launch selects ${selection.label}, waits for video, and reuses`,
    async (t) => {
      const root = await directory(t);
      if (selection.roms) {
        const roms = join(root, "vice");
        await mkdir(roms, { recursive: true });
        await writeFile(join(roms, "JiffyDOS_C64.bin"), Buffer.alloc(8192));
        await writeFile(join(roms, "JiffyDOS_1541-II.bin"),
          Buffer.alloc(16384));
      }
      const binary = join(root, "zig-out/bin/c64-host");
      await writeFile(binary, `#!/usr/bin/env node
const { createServer } = require('node:net');
const args = process.argv.slice(2);
const path = args[args.indexOf('--socket') + 1];
const image = Buffer.from('${png.toString("base64")}', 'base64');
let observations = 0;
const server = createServer(socket => {
  let input = '';
  socket.on('data', part => {
    input += part;
    if (!input.endsWith('\\n')) return;
    const request = JSON.parse(input);
    const videoReady = request.op === 'observe' && ++observations > 1;
    const bytes = videoReady ? image : Buffer.alloc(0);
    const metadata = { version: 1, id: request.id, ok: true,
      firmware: args[args.indexOf('--firmware') + 1],
      host_pid: process.pid, state: { pid: process.pid, observations,
        borderless: args.includes('--borderless'),
        modemFlag: args.includes('--modem'),
        commentary: args.includes('--commentary'),
        silentLayers: ['keyboard', 'joystick', 'power'].every(layer =>
          args.includes('--no-' + layer + '-sound')),
        token: !!(process.env.C64_TEST_API_TOKEN || process.env.C64_COMPATIBLE),
      },
      image: { byte_length: bytes.length } };
    metadata.state.cwd = process.cwd();
    metadata.state.coreOverride = args.includes("--core");
    metadata.state.soundOverride = args.includes("--sound-dir");
    metadata.state.charsetOverride = args.includes("--text-charset");
    const json = Buffer.from(JSON.stringify(metadata));
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(json.length);
    socket.end(Buffer.concat([prefix, json, bytes]));
  });
});
server.listen(path);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
`, { mode: 0o700 });
      const original = process.env;
      process.env = { ...original, C64_TEST_API_TOKEN: "fixture-secret",
        C64_COMPATIBLE: "private provider config" };
      t.after(() => { process.env = original; });
      const controller = new Controller(join(root, "state/host.sock"));
      const options = { ...configuration(root),
        disks: join(root, "disks"), keyboardSound: false,
        joystickSound: false, powerSound: false,
        borderless: selection.roms, commentary: selection.roms };
      const first = await prepareHost(controller, options, selection.requested);
      assert.ok("pid" in first && first.pid);
      t.after(async () => {
        process.kill(first.pid!, "SIGTERM");
        for (let i = 0; i < 100; i++) {
          try { process.kill(first.pid!, 0); } catch { return; }
          await sleep(20);
        }
        process.kill(first.pid!, "SIGKILL");
      });

      const status = await controller.status();

      assert.equal(first.started, true);
      assert.equal(first.firmware, selection.expected);
      assert.equal(status.pid, first.pid);
      assert.equal(status.observations, 2,
        "A listening socket without video must not finish startup");
      assert.equal(status.token, false);
      assert.equal(status.cwd, options.stateDir);
      assert.equal(status.coreOverride, false);
      assert.equal(status.soundOverride, false);
      assert.equal(status.charsetOverride, false);
      assert.equal(status.silentLayers, true);
      assert.equal(status.borderless, selection.roms);
      assert.equal(status.commentary, selection.roms);
      assert.equal(status.modemFlag, false);
      assert.deepEqual((await controller.observe()).image, png);
      const expected = { started: false, firmware: selection.expected };
      assert.deepEqual(await ensureHost(controller, selection.expected,
        options), expected);
      assert.deepEqual(await ensureHost(controller, selection.expected,
        { attach: true, binary: "/missing/host" }), expected);
      // Operator startup preferences never change a running machine, even
      // when the requested profile differs or its local ROMs are missing.
      const other = selection.expected === "stock" ? "jiffydos" : "stock";
      const changed = { ...options, borderless: !options.borderless,
        commentary: !options.commentary };
      assert.deepEqual(await prepareHost(controller, changed, other), expected);
      assert.deepEqual(await prepareHost(controller,
        { ...changed, attach: true }, other), expected);
      const attached = await controller.status();
      assert.equal(attached.pid, first.pid);
      assert.equal(attached.borderless, selection.roms);
      assert.equal(attached.commentary, selection.roms);
      assert.equal(attached.modemFlag, false);
  });
}

test("launcher preserves display options and mandatory Pi restrictions",
  async (t) => {
    const root = await directory(t);
    const hook = join(root, "spawn.mjs");
    const result = join(root, "spawn.json");
    const parser = new URL("../../node_modules/@earendil-works/" +
      "pi-coding-agent/dist/cli/args.js", import.meta.url).href;
    // Intercept only Pi's spawn. --help skips all native host interaction.
    await writeFile(hook, `
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { parseArgs } from ${JSON.stringify(parser)};
import { applyAgentDirArg } from
  ${JSON.stringify(new URL("./agent-dir-arg.js", parser).href)};
cp.spawn = (_file, args, options) => {
  const cli = args.findIndex(arg => arg.endsWith('/dist/cli.js'));
  const selected = applyAgentDirArg(args.slice(cli + 1));
  const parsed = { ...parseArgs(selected.args), agentDir: selected.agentDir };
  writeFileSync(${JSON.stringify(result)}, JSON.stringify({
    args, parsed,
    host: JSON.parse(options.env.C64_HOST_OPTIONS),
    resume: options.env.C64_RESUME_COMMAND,
  }));
  const child = new EventEmitter();
  queueMicrotask(() => child.emit('exit', 0));
  return child;
};
syncBuiltinESMExports();
`);

    const profile = join(root, "profile");
    await mkdir(profile, { mode: 0o700 });
    await writeFile(join(profile, "resident.json"), JSON.stringify({
      host: { binary: "/not-installed/c64-host" },
    }));

    for (const name of ["borderless", "commentary"]) {
      for (const enabled of [false, true]) {
        // Separators and missing values previously consumed fixed flags.
        for (const extra of [[], ["--", "hello"], ["--model"]]) {
          await promisify(execFile)(process.execPath, [
            "--import", "tsx", "--import", hook, "agent/launch.ts",
            "--agent-dir", join(root, "profile"),
            "--host-state-dir", join(root, "state"),
            "--system-dir", root, "--help",
            ...(enabled ? [`--${name}`] : []), ...extra,
          ]);
          const launched = JSON.parse(await readFile(result, "utf8"));

          assert.equal(launched.host[name], enabled);
          assert.equal(launched.host.binary, "/not-installed/c64-host");
          assert.equal(launched.resume.includes(` --${name}`), enabled);
          assert.equal(launched.args.includes(`--${name}`), false);
          assert.equal(launched.parsed.agentDir, profile);
          assert.equal(launched.parsed.sessionDir, join(profile, "sessions"));
          assert.equal(launched.parsed.noBuiltinTools, true);
          assert.equal(launched.parsed.noExtensions, true);
          assert.ok(launched.parsed.extensions[0].endsWith(
            "/agent/c64-extension.ts"));
          assert.ok(launched.parsed.tools.includes("power_status"));
          assert.ok(!launched.parsed.messages.includes("--no-builtin-tools"));
        }
      }
    }
  });

test("failed native launch reports its log, not a login error", async (t) => {
  const root = await directory(t);
  await writeFile(join(root, "zig-out/bin/c64-host"), "#!/bin/sh\nexit 3\n",
    { mode: 0o700 });
  const controller = new Controller(join(root, "host.sock"));

  await assert.rejects(ensureHost(controller, "stock", {
    ...configuration(root),
    disks: join(root, "disks"),
  }), /C64 host exited during startup.*host\.log/);
});
