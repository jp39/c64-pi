// Real VICE + Pi SDK + scripted local inference. No real credentials or API.
import assert from "node:assert/strict";
import { resolveHostBinary } from "../config.ts";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, readFile, open } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { inflateSync } from "node:zlib";
import { setTimeout as sleep } from "node:timers/promises";
import { Controller } from "../controller.ts";
import { apiFixture, type Call } from "./fixture.ts";

const root = resolve(import.meta.dirname, "../..");
const output = await mkdtemp(join(tmpdir(), "c64-pi-"));
const collection = join(output, "disks");
const manuals = join(output, "manuals");
await mkdir(collection);
await mkdir(manuals);
await writeFile(join(manuals, "users-guide.txt"),
  "Fixture book.\nA fixture mentions SAVE.\n");
const storage = join(output, "storage");
await mkdir(storage);
const storageId =
  "dc56061c52ac3f38d99d57938641d8b0e145166442e94cf9982081920a8b67ec";
const source = join(storage, `${storageId}.d64`);
execFileSync("c1541", ["-format", "PI,01", "d64", source], { stdio: "ignore" });
const hash = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const originalHash = hash(await readFile(source));
const socket = join(output, "host.sock");
const controller = new Controller(socket);
const images: Buffer[] = [];
let framesWhileThinking = 0;
// Longer than one native input batch, with real C64-sized source lines.
const program = '10 PRINT CHR$(147);"PI GARAGE"\n' +
  Array.from({ length: 10 }, (_, i) =>
    `${20 + i * 10} REM TYPING BATCH ${i}\n`).join("") +
  'RUN\nSAVE "RESIDENT",8\n';
assert.ok(program.length > 256);

function findImages(value: any): Buffer[] {
  if (!value || typeof value !== "object") return [];
  if (value.type === "image_url") {
    return [Buffer.from(value.image_url.url.split(",")[1], "base64")];
  }
  return Object.values(value).flatMap(findImages);
}
function firstLine(image: Buffer) {
  const compressed = [];
  for (let at = 8; at < image.length;) {
    const size = image.readUInt32BE(at);
    if (image.toString("ascii", at + 4, at + 8) === "IDAT") {
      compressed.push(image.subarray(at + 8, at + 8 + size));
    }
    at += size + 12;
  }
  const pixels = inflateSync(Buffer.concat(compressed));
  const rows = [];
  const stride = 384 * 3 + 1;
  for (let y = 35; y < 43; y++) {
    rows.push(pixels.subarray(y * stride + 1 + 32 * 3,
      y * stride + 1 + 112 * 3));
  }
  return Buffer.concat(rows);
}
const api = await apiFixture(async (body, turn) => {
  assert.ok(body.messages[0].content.startsWith("You are an '80s kid."));
  assert.ok(!JSON.stringify(body).includes("fixture-secret"));
  if (turn === 1) {
    assert.equal(findImages(body.messages).length, 0,
      "A task must not start with an unsolicited screenshot");
    const before = (await controller.observe()).metadata.image.sequence;
    await sleep(500);
    framesWhileThinking = (await controller.observe()).metadata.image.sequence -
      before;
  }
  if (turn === 5 || turn === 10) {
    images.push(findImages(body.messages).at(-1)!);
  }
  const actions: Record<number, Call[]> = {
    1: [{ name: "list_manuals", args: {} },
      { name: "search_manual", args: {
        manual_id: "users-guide", query: "SAVE" } },
      { name: "read_manual", args: {
        manual_id: "users-guide", line_count: 2 } },
      { name: "list_disks", args: {} }],
    3: [{ name: "type", args: { text: program } }],
    4: [{ name: "wait", args: { milliseconds: 4000 } },
      { name: "wait", args: { milliseconds: 4000 } },
      { name: "observe", args: { text: false } }],
    5: [{ name: "reset", args: {} },
      { name: "wait", args: { milliseconds: 3000 } },
      { name: "observe", args: { text: false } }],
    6: [{ name: "type", args: { text: 'LOAD "RESIDENT",8\n' } }],
    7: [{ name: "wait", args: { milliseconds: 4000 } },
      { name: "wait", args: { milliseconds: 4000 } }],
    8: [{ name: "type", args: { text: "RUN\n" } }],
    9: [{ name: "wait", args: { milliseconds: 500 } },
      { name: "observe", args: { text: false } }],
    10: [],
  };
  if (turn === 2) {
    const results = body.messages.filter((m: any) => m.role === "tool");
    const text = (value: any) => typeof value === "string" ? value :
      value.filter((p: any) => p.type === "text")
        .map((p: any) => p.text).join("");
    assert.equal(JSON.parse(text(results[0].content))[0].available, true);
    assert.equal(JSON.parse(text(results[1].content)).matches[0].line, 2);
    assert.ok(JSON.parse(text(results[2].content)).text.includes("Fixture"));
    const disks = JSON.parse(text(results.at(-1).content));
    actions[2] = [{ name: "insert_disk", args: { disk_id: disks[0].id } }];
  }
  assert.ok(actions[turn], "Unexpected model turn");
  return actions[turn];
});

const log = await open(join(output, "host.log"), "w");
const env = { ...process.env, SDL_VIDEODRIVER: "dummy",
  SDL_AUDIODRIVER: "dummy", C64_FIXTURE_TOKEN: "fixture-secret" };
const host = spawn(await resolveHostBinary(), [
  "--socket", socket, "--disks", collection,
  "--storage-disks", storage,
  "--mute", "--seconds", "100",
  "--save-dir", join(output, "saves"),
  "--system-dir", join(output, "system"),
  "--output", join(output, "host"),
], { cwd: root, env, stdio: ["ignore", log.fd, log.fd] });
const hostExit = once(host, "exit");
let agent: ReturnType<typeof spawn> | undefined;
try {
  const deadline = performance.now() + 10000;
  while (true) {
    try { await controller.status(); break; } catch { /* Await socket. */ }
    assert.equal(host.exitCode, null);
    assert.ok(performance.now() < deadline, "Host did not listen");
    await sleep(20);
  }
  await sleep(3200);
  const boot = await controller.observe();
  agent = spawn("./scripts/c64-pi", [
    "--agent-dir", join(output, "config"), "--model", "fixture",
    "--base-url", api.url, "--token-env", "C64_FIXTURE_TOKEN",
    "--socket", socket, "--manual-dir", manuals, "--max-turns", "12",
    "--task", "Print PI GARAGE, save, reset, reload, run.", "--verbose",
  ], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  let transcript = "";
  agent.stdout!.on("data", (part) => { transcript += part; });
  agent.stderr!.on("data", (part) => { transcript += part; });
  const timer = setTimeout(() => agent?.kill("SIGKILL"), 85000);
  const [code] = await once(agent, "exit");
  clearTimeout(timer);
  await writeFile(join(output, "agent.log"), transcript);

  assert.equal(code, 0, transcript);
  assert.ok(!transcript.includes(": error"), transcript);
  assert.deepEqual(api.failures, []);
  assert.equal(api.requests.length, 10);
  assert.ok(framesWhileThinking >= 15, "C64 paused while Pi thought");
  assert.equal(images.length, 2);
  for (let i = 0; i < images.length; i++) {
    await writeFile(join(output, `program-${i}.png`), images[i]);
  }
  assert.deepEqual(firstLine(images[0]), firstLine(images[1]));
  assert.notDeepEqual(firstLine(boot.image), firstLine(images[1]));
  const final = await controller.observe();
  await writeFile(join(output, "final.png"), final.image);
  assert.equal(final.metadata.epoch, boot.metadata.epoch + 1);
  assert.equal(host.exitCode, null, "Agent exit stopped the C64");
  assert.notEqual(hash(await readFile(source)), originalHash);
} finally {
  if (agent?.exitCode === null) agent.kill("SIGKILL");
  host.kill("SIGTERM");
  await hostExit;
  await log.close();
  await api.close();
}
assert.equal(host.exitCode, 0);
console.log(`Pi/C64 acceptance passed: ${output}`);
