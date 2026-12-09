import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Controller, CommandUncertain, RemoteError } from "../controller.ts";
import { png } from "./fixture.ts";
import { HostPower, HostPowerUncertain, prepareHost } from "../host.ts";

function encode(metadata: any, image = Buffer.alloc(0)) {
  const json = Buffer.from(JSON.stringify(metadata));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(json.length);
  return Buffer.concat([prefix, json, image]);
}
async function fixture(t: any, reply: (request: any) => Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "c64-wire-"));
  const path = join(dir, "host.sock");
  const server = createServer((socket) => {
    let input = "";
    socket.on("data", (part) => {
      input += part;
      if (input.endsWith("\n")) {
        const bytes = reply(JSON.parse(input));
        socket.write(bytes.subarray(0, 2));
        socket.end(bytes.subarray(2));
      }
    });
  });
  server.listen(path);
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((done) => server.close(() => done()));
    await rm(dir, { recursive: true, force: true });
  });
  return new Controller(path);
}

test("Unix framing handles fragmented headers and owned media", async (t) => {
  const controller = await fixture(t, ({ id }) => encode({
    version: 1, id, ok: true, epoch: 0,
    image: { byte_length: png.length },
  }, png));

  const capture = await controller.observe();
  assert.deepEqual(capture.image, png);
  assert.equal(capture.audio.length, 0);
});

test("only commentary gets the larger bounded request envelope", async (t) => {
  let calls = 0;
  const controller = await fixture(t, ({ id, op, text }) => {
    calls++;
    assert.equal(op, "commentary");
    assert.equal(text.length, 8192);
    return encode({ version: 1, id, ok: true });
  });

  await controller.request("commentary", { text: "x".repeat(8192) });
  await assert.rejects(controller.request("commentary", {
    text: "x".repeat(65536),
  }), /Request exceeds 65536 B/);
  await assert.rejects(controller.request("type", {
    text: "x".repeat(1024),
  }), /Request exceeds 1024 B/);
  assert.equal(calls, 1);
});

test("history media is split in order and malformed series fail closed",
  async (t) => {
    let calls = 0;
    const controller = await fixture(t, ({ id, history_ms, frames }) => {
      assert.equal(history_ms, 1000);
      assert.equal(frames, 2);
      const images = [1, 2].map((sequence) => ({
        mime_type: "image/png", byte_length: png.length,
        captured_ns: sequence * 100, sequence,
      }));
      if (++calls === 2) images[1].captured_ns = 100;
      if (calls === 3) images[1].byte_length++;
      return encode({ version: 1, id, ok: true,
        images, history: { requested_ms: history_ms,
          requested_frames: frames, returned_frames: images.length },
        snapshot_ns: 201,
      }, Buffer.concat([png, png]));
    });
    const args = { history_ms: 1000, frames: 2 };
    const capture = await controller.observe(undefined, args);
    assert.deepEqual(capture.images, [png, png]);
    assert.equal(capture.image.length, 0);
    assert.equal(capture.audio.length, 0);
    await assert.rejects(controller.observe(undefined, args), /metadata/);
    await assert.rejects(controller.observe(undefined, args), /media/);
  });

test("screen text preserves fixed-width rows and rejects malformed grids",
  async (t) => {
    const blank = " ".repeat(40);
    const rows = ["READY.~".padEnd(40), ...Array<string>(24).fill(blank)];
    const grid = { rows, encoding: "unicode",
      captured_ns: 7, sequence: 2 };
    let calls = 0;
    const controller = await fixture(t, ({ id, op }) => {
      assert.equal(op, "screen_text");
      calls++;
      const screen_text = calls === 1 ? grid : calls === 2 ?
        { ...grid, rows: [rows[0] + "\n", ...rows.slice(1)] } :
        { ...grid, captured_ns: -1 };
      return encode({ version: 1, id, ok: true, snapshot_ns: 8, epoch: 0,
        screen_text });
    });

    assert.deepEqual(await controller.screenText(),
      { rows, captured_ns: 7, sequence: 2, snapshot_ns: 8, epoch: 0 });
    await assert.rejects(controller.screenText(), /Invalid host text grid/);
    await assert.rejects(controller.screenText(), /Invalid host text metadata/);
  });

test("legacy screen text rejection explains how to upgrade the live host",
  async (t) => {
    const controller = await fixture(t, () => encode({
      version: 1, id: null, ok: false, error: "InvalidRequest",
    }));

    await assert.rejects(controller.screenText(), {
      name: "Error", message: /does not support screen text.*restart/,
    });
    await assert.rejects(controller.observe(), /Mismatched host response/);
  });

test("Unicode text counts cells, rejects unsafe scalars, and never retries",
  async (t) => {
    const blank = " ".repeat(40);
    const first = "\u00a3\u2191\u2190\u2665\u250c\u{1fb72}" + " ".repeat(34);
    const rows = [first, ...Array<string>(24).fill(blank)];
    const malformed = [
      first + " ", "\u0301" + " ".repeat(39),
      "\u202e" + " ".repeat(39), "\ud800" + " ".repeat(39),
      "\uee1f" + " ".repeat(39), "\u001b" + " ".repeat(39),
    ];
    let calls = 0;
    const controller = await fixture(t, ({ id, op, ...args }) => {
      assert.equal(op, "screen_text");
      assert.deepEqual(args, { version: 1 });
      const row = calls === 0 ? first : malformed[calls - 1];
      calls++;
      if (row === undefined) return encode({ version: 1, id, ok: true,
        snapshot_ns: 8, epoch: 0, screen_text: { rows,
          captured_ns: 7, sequence: 2 } });
      return encode({ version: 1, id, ok: true, snapshot_ns: 8, epoch: 0,
        screen_text: { rows: [row, ...rows.slice(1)], encoding: "unicode",
          captured_ns: 7, sequence: 2 } });
    });

    assert.equal(Array.from(first).length, 40);
    assert.equal(first.length, 41);
    assert.deepEqual((await controller.screenText()).rows, rows);
    for (let i = 0; i < malformed.length; i++) {
      await assert.rejects(controller.screenText(), /Invalid host text grid/);
    }
    await assert.rejects(controller.screenText(),
      /does not support Unicode screen text.*restart/);
    assert.equal(calls, malformed.length + 2);
  });

test("malformed media and mismatched responses fail closed", async (t) => {
  let response = 0;
  const controller = await fixture(t, ({ id }) => encode([
    { version: 1, id: id + 1, ok: true },
    { version: 1, id, ok: true, image: { byte_length: null } },
    { version: 1, id, ok: true, image: { byte_length: 1 } },
    { version: 1, id, ok: false },
  ][response++]));

  for (let i = 0; i < 4; i++) await assert.rejects(controller.observe());
});

test("a lost shutdown acknowledgement is uncertain and never replayed",
  async (t) => {
    let shutdowns = 0;
    const controller = await fixture(t, ({ id, op, target_pid }) => {
      if (op === "status") return encode({
        version: 1, id, ok: true, host_pid: 1234, state: {},
      });
      assert.equal(op, "power_off");
      assert.equal(target_pid, 1234);
      shutdowns++;
      return Buffer.alloc(0);
    });
    const power = new HostPower(controller, {});

    await assert.rejects(power.off(), HostPowerUncertain);
    assert.equal(shutdowns, 1);
  });

test("accepted command with lost history is uncertain and is never replayed",
  async (t) => {
    let effects = 0;
    const controller = await fixture(t, ({ id, op }) => {
      if (op === "command_status") return encode({
        version: 1, id, ok: false, error: "UnknownCommand",
      });
      effects++;
      return encode({ version: 1, id, ok: true });
    });

    await assert.rejects(controller.command("reset"), CommandUncertain);
    assert.equal(effects, 1);
  });

test("firmware selection never restarts a mismatched or legacy host",
  async (t) => {
    let firmware: string | undefined = "jiffydos";
    const operations: string[] = [];
    const controller = await fixture(t, ({ id, op }) => {
      operations.push(op);
      return encode({ version: 1, id, ok: true, host_pid: 1234,
        state: {}, firmware });
    });
    const power = new HostPower(controller, {});

    await assert.rejects(power.on(undefined as any), /explicitly/);
    assert.deepEqual(operations, []);
    assert.deepEqual(await power.on("jiffydos"),
      { state: "on", changed: false, firmware: "jiffydos" });
    await assert.rejects(power.on("stock"),
      /Save work and explicitly power off/);
    assert.deepEqual(await prepareHost(controller, {}, "stock"),
      { started: false, firmware: "jiffydos" });

    firmware = undefined;
    await assert.rejects(power.on("jiffydos"), /unknown/);
    await assert.rejects(power.on("stock"), /unknown/);
    assert.deepEqual(await prepareHost(controller, {}, "jiffydos"),
      { started: false, firmware: "unknown" });
    assert.ok(operations.every((op) => op === "status"));
  });

test("explicit rejection is not confused with an uncertain command",
  async (t) => {
    const controller = await fixture(t, ({ id, op }) => {
      if (op === "insert_disk") return encode({
        version: 1, id, ok: false, error: "UnknownDisk",
      });
      return encode({ version: 1, id, ok: true, command: {
        status: op === "label_disk" ? "accepted" : "failed",
        error: "LabelPersistenceUncertain",
      } });
    });

    await assert.rejects(controller.command("insert_disk"), RemoteError);
    await assert.rejects(controller.command("label_disk"), CommandUncertain);
  });
