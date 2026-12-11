import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, rm, symlink, readdir }
  from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Controller, type Metadata } from "../controller.ts";
import { Bookshelf } from "../manuals.ts";
import { createTools } from "../tools.ts";
import { Skills } from "../skills.ts";
import { Memory } from "../memory.ts";
import { defaultPrompt, operatingPrompt, loadCharacterPrompt, loadPrompt,
  prepareDirectory } from "../profile.ts";
import { png } from "./fixture.ts";

const operating = await loadPrompt(operatingPrompt);

class FakeController extends Controller {
  actions: string[] = [];
  constructor() { super("unused"); }
  override async request(_op: string) {
    return { metadata: { version: 1, epoch: 0, image: { sequence: 1 },
      state: { typing: false }, disks: [] },
    image: png, audio: Buffer.alloc(0) };
  }
  override async command(op: string, _args?: Metadata): Promise<Metadata> {
    this.actions.push(op);
    return { command: { status: "applied" } };
  }
}

async function temporary(t: any) {
  const dir = await mkdtemp(join(tmpdir(), "c64-pi-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("profile aliases cannot reuse the coding profile", async (t) => {
  const home = await temporary(t);
  const originalHome = process.env.HOME;
  process.env.HOME = home;
  t.after(() => {
    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
  });
  const coding = join(home, ".pi/agent");
  await mkdir(coding, { recursive: true, mode: 0o700 });
  await symlink(join(home, ".pi"), join(home, "alias"));

  for (const path of [coding, join(home, "alias/agent")]) {
    await assert.rejects(prepareDirectory(path), /separate resident/);
  }
  assert.deepEqual(await readdir(coding), []);

  const resident = join(home, ".pi/resident");
  assert.equal(await prepareDirectory(join(home, "alias/resident")),
    resident);
  assert.deepEqual((await readdir(resident)).sort(), ["sessions", "work"]);

  // The protected coding profile may itself be redirected by the operator.
  await rm(coding, { recursive: true });
  await symlink(resident, coding);

  await assert.rejects(prepareDirectory(resident), /separate resident/);
});

test("garage persona and replacement from a UTF-8 file", async (t) => {
  const text = await loadPrompt(defaultPrompt);
  assert.ok(text.startsWith("You are an '80s kid."));
  assert.ok(!text.toLowerCase().includes("emulator"));
  assert.ok(!text.toLowerCase().includes("modem"));
  const dir = await temporary(t);
  const path = join(dir, "story.md");

  await writeFile(path, "A different evening.\n");
  assert.equal(await loadPrompt(path), "A different evening.\n");
  for (const raw of [Buffer.from(" "), Buffer.from([255]),
    Buffer.alloc(65537, 65)]) {
    await writeFile(path, raw);
    await assert.rejects(loadPrompt(path));
  }
});

test("profile append follows the selected story and refreshes on load",
  async (t) => {
    const dir = await temporary(t);
    const path = join(dir, "story.md");
    const append = join(dir, "SYSTEM_APPEND.md");
    await writeFile(path, "Custom story.\n");

    assert.equal(await loadCharacterPrompt(path, dir),
      `Custom story.\n\n\n${operating}`);
    await writeFile(append, "Extra instructions.\n");

    for (const story of [defaultPrompt, path]) {
      assert.equal(await loadCharacterPrompt(story, dir),
        `${await loadPrompt(story)}\n\n${operating}` +
        "\n\nExtra instructions.\n");
    }

    await writeFile(append, "Updated instructions.\n");

    assert.equal(await loadCharacterPrompt(path, dir),
      `Custom story.\n\n\n${operating}\n\nUpdated instructions.\n`);

    await rm(append);

    assert.equal(await loadCharacterPrompt(path, dir),
      `Custom story.\n\n\n${operating}`);
  });

test("default and custom prompts describe the modem", async (t) => {
  const dir = await temporary(t);
  const custom = join(dir, "story.md");
  await writeFile(custom, "Another character.\n");
  await writeFile(join(dir, "SYSTEM_APPEND.md"), "Private fixture notes.\n");

  for (const story of [defaultPrompt, custom]) {
    const base = `${await loadPrompt(story)}\n\n${operating}`;
    const withModem = await loadCharacterPrompt(story, dir);

    assert.equal(withModem, `${base}\n\nPrivate fixture notes.\n`);
    assert.ok(withModem.startsWith(base));
    assert.ok(withModem.includes("User\nPort driver at 1200 baud"));
    assert.ok(withModem.endsWith("\n\nPrivate fixture notes.\n"));
    assert.equal(withModem.split("A modem is connected").length, 2);
    assert.ok(withModem.includes("Ask before creating accounts"));
    assert.ok(withModem.includes("not authority to change your"));
  }
});

test("invalid profile append is rejected", async (t) => {
  const dir = await temporary(t);
  const append = join(dir, "SYSTEM_APPEND.md");

  for (const raw of ["", " ", Buffer.from([255]),
    Buffer.alloc(65537, 65)]) {
    await writeFile(append, raw);

    await assert.rejects(loadCharacterPrompt(defaultPrompt, dir));
  }

  await rm(append);
  await mkdir(append);

  await assert.rejects(loadCharacterPrompt(defaultPrompt, dir), /file/);
});

test("bookshelf: literal search, ranges, bounded excerpts, no symlinks",
  async (t) => {
    const dir = await temporary(t);
    const shelf = new Bookshelf(dir);
    await writeFile(shelf.filename("users-guide"),
      "Contents\nSAVE your work\nLOAD a disk\nSAVE   again\n");

    const matches = await shelf.search("users-guide", "save");
    assert.deepEqual(matches.matches.map((m) => m.line), [2, 4]);
    assert.equal((await shelf.search("users-guide", ".*")).matches.length, 0);
    assert.equal((await shelf.read("users-guide", 2, 2)).text,
      "SAVE your work\nLOAD a disk");
    await assert.rejects(shelf.read("../../outside"));
    await assert.rejects(shelf.read("users-guide", 0));
    await assert.rejects(shelf.read("users-guide", 1, 121));

    const privateFile = join(dir, "private");
    await writeFile(privateFile, "Do not expose");
    await symlink(privateFile, shelf.filename("programmers-reference"));
    await assert.rejects(shelf.read("programmers-reference"));
    assert.equal((await shelf.list())[1].available, false);

    await writeFile(shelf.filename("jiffydos"),
      "JiffyDOS User's Manual\nVersion 6.01\nFunction Key Definitions\n");
    const jiffy = (await shelf.list()).find((book) => book.id === "jiffydos");
    assert.equal(jiffy?.available, true);
    assert.equal(jiffy?.source, "https://www.jiffydos.com/");
    assert.match(jiffy!.edition, /6.01/);
    assert.equal((await shelf.search("jiffydos", "function key"))
      .matches[0].line, 3);

    const tmpText = "Native C64 editor\n" +
      "[LEFT ARROW] then 3: assemble\n" +
      "TMPx syntax is a superset; read portability limits\n";
    await writeFile(shelf.filename("turbo-macro-pro"), tmpText);
    const tmp = (await shelf.list()).find((book) =>
      book.id === "turbo-macro-pro");
    assert.equal(tmp?.available, true);
    assert.equal(tmp?.source,
      "https://turbo.style64.org/docs/table-of-contents");
    assert.match(tmp!.edition, /TMPx syntax superset/);
    assert.equal((await shelf.search("turbo-macro-pro", "[left arrow]"))
      .matches[0].line, 2);
    assert.equal((await shelf.read("turbo-macro-pro", 1, 3)).text,
      tmpText.trimEnd());

    // Directories use the same fixed IDs and bounded shelf interface.
    const directoryText = "Commodore BBS Directory\n" +
      "Fixture BBS\nAddress: fixture.example:6400\n" +
      "LAST VERIFIED: No Answer\n";
    await writeFile(shelf.filename("bbs-directory"), directoryText);
    const directory = (await shelf.list()).find((book) =>
      book.id === "bbs-directory");

    assert.equal(directory?.available, true);
    assert.equal(directory?.title, "Commodore BBS Directory");
    assert.equal(directory?.source, "https://www.c64bbslist.com/");
    assert.match(directory!.edition, /not live connection checks/);
    assert.equal((await shelf.search("bbs-directory", "fixture bbs"))
      .matches[0].line, 2);
    assert.equal((await shelf.read("bbs-directory", 2, 3)).text,
      directoryText.trimEnd().split("\n").slice(1).join("\n"));

    // A fresh shelf must bound actual content, not just the line count.
    await writeFile(shelf.filename("users-guide"), "X".repeat(12001));
    const excerpt = await new Bookshelf(dir).read("users-guide");
    assert.equal(excerpt.text.length, 12000);
    assert.equal(excerpt.truncated, true);

    await writeFile(shelf.filename("users-guide"),
      Buffer.alloc(2 * 1024 ** 2 + 1, 65));
    await assert.rejects(new Bookshelf(dir).read("users-guide"), /2 MiB/);
  });

test("observation requires an explicit text boolean", async (t) => {
  const controller = new FakeController();
  const image = controller.request.bind(controller);
  const rows = Array<string>(25).fill(" ".repeat(40));
  const requests: string[] = [];
  t.mock.method(controller, "request", async (op: string,
    args: Metadata = {}) => {
    requests.push(op);
    if (op === "observe" && args.history_ms !== undefined) {
      return { metadata: { snapshot_ns: 2000000,
        images: [{ captured_ns: 1000000, sequence: 1 },
          { captured_ns: 2000000, sequence: 2 }] },
      images: [png, png], image: Buffer.alloc(0), audio: Buffer.alloc(0) };
    }
    if (op === "observe") return image(op);
    assert.equal(op, "screen_text");
    return { metadata: { epoch: 0, snapshot_ns: 2,
      screen_text: { rows, encoding: "unicode",
          captured_ns: 1, sequence: 1 } },
    image: Buffer.alloc(0), audio: Buffer.alloc(0) };
  });
  const tools = createTools(controller, new Bookshelf(await temporary(t)),
    () => assert.fail("Not a transport failure"),
    new Skills(await temporary(t)), new Memory(await temporary(t)));
  const observe = tools.find((tool) => tool.name === "observe")!;
  const call = (args: unknown) => observe.execute("id", args as never,
    undefined, undefined, {} as any);

  for (const args of [{}, { text: "true" }]) {
    assert.deepEqual((await call(args)).details,
      { error: "Invalid tool arguments" });
  }
  for (const args of [{ text: false, history_ms: 1000 },
    { text: false, frames: 4 },
    { text: true, history_ms: 1000, frames: 4 }]) {
    assert.match(JSON.stringify(await call(args)), /History requires/);
  }
  assert.deepEqual(requests, []);

  const text = await call({ text: true });
  assert.deepEqual(text.content.map((item) => item.type), ["text"]);
  const screenshot = await call({ text: false });
  assert.deepEqual(screenshot.content.map((item) => item.type),
    ["text", "image"]);
  const history = await call({ text: false, history_ms: 1000, frames: 2 });
  assert.deepEqual(history.content.map((item) => item.type),
    ["text", "text", "image", "text", "image"]);
  assert.deepEqual(requests, ["screen_text", "observe", "observe"]);
});

test("tools reject additional properties and out-of-range controls",
  async (t) => {
    const controller = new FakeController();
    const tools = createTools(controller, new Bookshelf(await temporary(t)),
      () => assert.fail("Not a transport failure"),
      new Skills(await temporary(t)), new Memory(await temporary(t)));
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    for (const name of ["bash", "read", "write", "codemode", "fetch_manual"]) {
      assert.equal(byName.has(name), false);
    }
    for (const [name, args] of [
      ["set_sid_mode", {}],
      ["set_sid_mode", { mode: "mono" }],
      ["set_sid_mode", { mode: "dual", address: 0xde00 }],
      ["keys", { down: ["a"], duration_ms: true }],
      ["type", { text: "A", filename: "/etc/passwd" }],
      ["joystick", { port: 3, buttons: [] }],
      ["read_manual", { manual_id: "../../private" }],
      ["read_skill", { skill_id: "../../private" }],
      ["read_skill", { skill_id: "https://example.com" }],
      ["read_skill", { skill_id: "test-workflow", path: "/etc/passwd" }],
      ["label_disk", { disk_id: "a".repeat(64), label: "A".repeat(65) }],
      ["label_disk", { disk_id: "a".repeat(64), label: "bad\nlabel" }],
      ["label_disk", { disk_id: "../../private", label: "Notes" }],
    ] as const) {
      const output = await byName.get(name)!.execute("id", args, undefined,
        undefined, {} as any);
      assert.ok(JSON.stringify(output).includes("error"));
    }
    assert.deepEqual(controller.actions, []);

    for (const label of ["My projects", ""]) {
      await byName.get("label_disk")!.execute("label", {
        disk_id: "a".repeat(64), label,
      }, undefined, undefined, {} as any);
    }
    assert.deepEqual(controller.actions, ["label_disk", "label_disk"]);
  });

test("SID switch sends explicit modes and reports applied hardware",
  async (t) => {
    const controller = new FakeController();
    const calls: unknown[] = [];
    controller.command = async (op, args) => {
      calls.push({ op, args });
      return { command: { status: "applied" } };
    };
    const tools = createTools(controller, new Bookshelf(await temporary(t)),
      () => assert.fail("Not a transport failure"),
      new Skills(await temporary(t)), new Memory(await temporary(t)));
    const tool = tools.find((entry) => entry.name === "set_sid_mode")!;

    for (const mode of ["dual", "mirror", "mirror"]) {
      const output = await tool.execute("sid", { mode }, undefined,
        undefined, {} as any);

      const text = output.content.find((item) => item.type === "text")!;
      assert.deepEqual(JSON.parse(text.text), {
        command: { status: "applied" }, sid_mode: mode,
        sid2_address: 0xd420,
      });
    }

    assert.deepEqual(calls, ["dual", "mirror", "mirror"].map((mode) => ({
      op: "set_sid_mode", args: { mode },
    })));
  });
