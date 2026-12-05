import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink, readFile }
  from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { ensureHost, HostPower } from "../host.ts";
import { png } from "./fixture.ts";

async function directory(t: any) {
  const root = await mkdtemp(join(tmpdir(), "c64-launch-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "zig-out/bin"), { recursive: true });
  return root;
}

test("attach-only and missing build never start a process", async (t) => {
  const root = await directory(t);
  const controller = new Controller(join(root, "host.sock"));

  await assert.rejects(ensureHost(controller, { attach: true }),
    /omit --attach/);
  await assert.rejects(ensureHost(controller, { root }), /Build the C64 host/);
});

test("occupied socket paths and symlinks are never removed", async (t) => {
  const root = await directory(t);
  const target = join(root, "keep-me");
  const path = join(root, "host.sock");
  await writeFile(target, "precious");
  await symlink(target, path);

  const controller = new Controller(path);
  const power = new HostPower(controller, { root });
  await assert.rejects(ensureHost(controller, { root }), /already exists/);
  assert.deepEqual(await power.status(), { state: "unknown" });
  await assert.rejects(power.off(), /No shutdown requested/);
  assert.equal(await readFile(target, "utf8"), "precious");
});

test("launch waits for video and subsequent runs reuse the same host",
  async (t) => {
    const root = await directory(t);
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
      host_pid: process.pid, state: { pid: process.pid, observations,
        token: !!(process.env.C64_TEST_API_TOKEN || process.env.C64_COMPATIBLE),
      },
      image: { byte_length: bytes.length } };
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
    const options = { root, disks: join(root, "originals"),
      diskState: join(root, "working") };
    const first = await ensureHost(controller, options);
    assert.equal(first.started, true);
    assert.ok(first.pid);
    t.after(async () => {
      process.kill(first.pid!, "SIGTERM");
      for (let i = 0; i < 100; i++) {
        try { process.kill(first.pid!, 0); } catch { return; }
        await sleep(20);
      }
      process.kill(first.pid!, "SIGKILL");
    });

    const status = await controller.status();
    assert.equal(status.pid, first.pid);
    assert.equal(status.observations, 2,
      "A listening socket without video must not finish startup");
    assert.equal(status.token, false);
    assert.deepEqual((await controller.observe()).image, png);
    assert.deepEqual(await ensureHost(controller, options), { started: false });
    assert.deepEqual(await ensureHost(controller, { attach: true }),
      { started: false });
    assert.equal((await controller.status()).pid, first.pid);
  });

test("failed native launch reports its log, not a login error", async (t) => {
  const root = await directory(t);
  await writeFile(join(root, "zig-out/bin/c64-host"), "#!/bin/sh\nexit 3\n",
    { mode: 0o700 });
  const controller = new Controller(join(root, "host.sock"));

  await assert.rejects(ensureHost(controller, {
    root, disks: join(root, "originals"), diskState: join(root, "working"),
  }), /C64 host exited during startup.*host\.log/);
});
