import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Controller, CommandUncertain, RemoteError } from "../controller.ts";
import { png } from "./fixture.ts";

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

test("explicit rejection is not confused with an uncertain command",
  async (t) => {
    const controller = await fixture(t, ({ id }) => encode({
      version: 1, id, ok: false, error: "UnknownDisk",
    }));

    await assert.rejects(controller.command("insert_disk"), RemoteError);
  });
