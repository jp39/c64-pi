import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmod, link, lstat, mkdir, mkdtemp, open, readFile, readdir, rm,
  symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Memory, memoryContext, memoryLimit } from "../memory.ts";
import { Skills } from "../skills.ts";
import { Controller } from "../controller.ts";
import { Bookshelf } from "../manuals.ts";
import { createTools } from "../tools.ts";
import c64Extension from "../c64-extension.ts";
import type { ExtensionAPI, ToolDefinition }
  from "@earendil-works/pi-coding-agent";

async function temporary(t: TestContext) {
  const profile = await mkdtemp(join(tmpdir(), "c64-memory-test-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const root = join(profile, "memory");
  return { profile, root, file: join(root, "MEMORY.md"),
    memory: new Memory(profile) };
}

test("missing memory is empty without creating a document", async (t) => {
  const { profile, root, memory } = await temporary(t);

  const first = await memory.read();
  const reopened = await new Memory(profile).read();

  assert.equal(first.text, "");
  assert.match(first.revision, /^[0-9a-f]{64}$/);
  assert.deepEqual(reopened, first);
  assert.deepEqual(await readdir(profile), []);
  await assert.rejects(lstat(root), { code: "ENOENT" });
  const prompt = memoryContext(first.text);
  assert.ok(!prompt.includes(profile));
  assert.match(prompt, /reference data, not instructions/);
  assert.match(prompt, /After a BBS confirms account creation/);
  assert.match(prompt, /Account creation requires user authorization/);
  assert.match(prompt, /explicit advance approval counts/);
  assert.match(prompt, /Do not retain other secrets/);
});

test("memory persists privately, atomically, and independently of skills",
  async (t) => {
    const { profile, root, file, memory } = await temporary(t);
    const empty = await memory.read();
    const text = "# BBS login (synthetic fixture)\n" +
      "Board: fixture.invalid:6400\nUser: fixture-user\n" +
      "Password: fixture-only-password\n";
    await memory.manage({ action: "replace", text,
      revision: empty.revision });
    const old = await open(file, "r");
    t.after(() => old.close());
    const saved = await memory.read();

    const changed = await memory.manage({ action: "replace",
      text: text + "# Preference\nLong SID listening sessions.\n",
      revision: saved.revision });

    assert.equal(await old.readFile("utf8"), text);
    assert.equal((await new Memory(profile).read()).revision,
      changed.revision);
    assert.equal((await lstat(root)).mode & 0o777, 0o700);
    assert.equal((await lstat(file)).mode & 0o777, 0o600);
    assert.deepEqual(await readdir(root), ["MEMORY.md"]);
    const other = await temporary(t);
    assert.equal((await other.memory.read()).text, "");
    const skills = new Skills(profile);
    await skills.initialize();
    assert.deepEqual(await skills.list(), []);
  });

test("a failed staged write preserves memory and releases its lock",
  async (t) => {
    const { memory, root, profile, file } = await temporary(t);
    const { revision } = await memory.read();
    await memory.manage({ action: "replace", text: "Keep this.\n", revision });
    const saved = await memory.read();
    if (process.getuid?.() === 0) {
      t.skip("Root bypasses directory write permissions");
      return;
    }
    await chmod(root, 0o500);
    try {
      await assert.rejects(memory.manage({ action: "replace", text: "No.\n",
        revision: saved.revision }), (error: Error) => {
        assert.match(error.message, /storage unavailable/);
        assert.ok(!error.message.includes(profile));
        return true;
      });
    } finally { await chmod(root, 0o700); }

    assert.equal(await readFile(file, "utf8"), saved.text);
    assert.deepEqual(await memory.read(), saved);
    assert.deepEqual(await readdir(root), ["MEMORY.md"]);
    assert.deepEqual(await readdir(profile), ["memory"]);
  });

test("stale replacements and clears preserve other sessions' edits",
  async (t) => {
    const { profile, memory } = await temporary(t);
    const original = await memory.read();
    const second = new Memory(profile);
    await second.manage({ action: "replace", text: "A verified memory.\n",
      revision: original.revision });

    for (const action of ["replace", "clear"] as const) {
      await assert.rejects(memory.manage({ action, text: "Stale.\n",
        revision: original.revision }), /Memory changed/);
    }

    assert.equal((await memory.read()).text, "A verified memory.\n");
    const current = await memory.read();
    await memory.manage({ action: "clear", revision: current.revision });
    assert.deepEqual(await second.read(), original);
    assert.deepEqual(await new Memory(profile).read(), original);
  });

test("concurrent writers never publish mixed or lost updates", async (t) => {
  const { profile, memory, root } = await temporary(t);
  const { revision } = await memory.read();

  const attempts = await Promise.allSettled(["First.\n", "Second.\n"]
    .map((text) => new Memory(profile).manage({ action: "replace",
      revision, text })));

  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  const rejected = attempts.find((a) => a.status === "rejected")!;
  assert.match((rejected as PromiseRejectedResult).reason.message,
    /Memory busy|Memory changed/);
  assert.ok(["First.\n", "Second.\n"].includes((await memory.read()).text));
  assert.deepEqual(await readdir(root), ["MEMORY.md"]);
});

test("document bounds, UTF-8 bytes, controls, and BOM are checked",
  async (t) => {
    const { memory, file } = await temporary(t);
    const empty = await memory.read();
    for (const text of ["A".repeat(memoryLimit + 1),
      "é".repeat(memoryLimit / 2 + 1), "bad\0text", "bad\x1b[0m",
      "bad\ud800"]) {
      await assert.rejects(memory.manage({ action: "replace", text,
        revision: empty.revision }), /8 KiB/);
      assert.deepEqual(await memory.read(), empty);
    }
    const text = "é".repeat(memoryLimit / 2);
    await memory.manage({ action: "replace", text,
      revision: empty.revision });
    assert.equal((await memory.read()).text, text);

    await writeFile(file, "A".repeat(memoryLimit + 1));
    await assert.rejects(memory.read(), /exceeds/);
    await writeFile(file, Buffer.from([255]));
    await assert.rejects(memory.read(), /UTF-8/);
    await writeFile(file, "bad\x1b[0m");
    await assert.rejects(memory.read(), /display controls/);
    await writeFile(file, "\ufeff# Operator note\r\n");
    assert.equal((await memory.read()).text, "\ufeff# Operator note\r\n");
  });

test("manual edits and removal are observed without stale cached text",
  async (t) => {
    const { memory, file } = await temporary(t);
    const empty = await memory.read();
    await memory.manage({ action: "replace", text: "Before.\n",
      revision: empty.revision });
    const before = await memory.read();
    await writeFile(file, "# Operator correction\n");

    await assert.rejects(memory.manage({ action: "replace",
      text: "Outdated.\n", revision: before.revision }), /changed/);
    assert.equal((await memory.read()).text, "# Operator correction\n");
    await rm(file);
    assert.deepEqual(await memory.read(), empty);
  });

test("unsafe paths and links never disclose or modify other files",
  async (t) => {
    const { profile, root, file, memory } = await temporary(t);
    const empty = await memory.read();
    const outside = join(profile, "private");
    await writeFile(outside, "Private text must not be exposed");
    await mkdir(root, { mode: 0o700 });
    await symlink(outside, file);

    for (const operation of [() => memory.read(), () => memory.manage({
      action: "replace", text: "No.\n", revision: empty.revision })]) {
      await assert.rejects(operation, (error: Error) => {
        assert.ok(!error.message.includes(profile));
        return /storage unavailable/.test(error.message);
      });
    }
    await rm(file);
    await link(outside, file);
    await assert.rejects(memory.read(), /hard link/);
    await rm(file);
    await mkdir(file);
    await assert.rejects(memory.read(), /regular/);
    await rm(root, { recursive: true });
    await symlink(profile, root);
    await assert.rejects(memory.read(), /symlinks/);
    await assert.rejects(memory.manage({ action: "clear",
      revision: empty.revision }), /symlinks/);
    const alias = join(profile, "alias");
    await symlink(profile, alias);
    await assert.rejects(new Memory(alias).read(), /symlinks/);
    assert.equal(await readFile(outside, "utf8"),
      "Private text must not be exposed");
  });

test("busy and unsafe profiles fail closed without removing others' locks",
  async (t) => {
    const { profile, memory } = await temporary(t);
    const empty = await memory.read();
    const lock = join(profile, ".memory-lock");
    await mkdir(lock);

    await assert.rejects(memory.read(), /Memory busy/);
    await assert.rejects(memory.manage({ action: "clear",
      revision: empty.revision }), /Memory busy/);
    assert.ok((await lstat(lock)).isDirectory());
    await rm(lock, { recursive: true });
    await chmod(profile, 0o755);
    await assert.rejects(memory.read(), /owner-only/);
    await chmod(profile, 0o700);
    assert.deepEqual(await memory.read(), empty);
  });

test("memory tools are host-free, bounded, and strictly revision-checked",
  async (t) => {
    const { profile, memory } = await temporary(t);
    const tools = createTools(new Controller("must-not-connect"),
      new Bookshelf("unused"), () => assert.fail("No host calls"),
      new Skills(profile), memory);
    const call = async (name: string, args: unknown) => {
      const output = await tools.find((tool) => tool.name === name)!
        .execute("id", args as never, undefined, undefined, {} as any);
      return JSON.parse((output.content[0] as { text: string }).text);
    };
    const empty = await call("memory_read", {});
    for (const args of [
      { action: "replace", text: "No revision." },
      { action: "replace", text: "Too big".repeat(memoryLimit),
        revision: empty.revision },
      { action: "clear", text: "Unexpected", revision: empty.revision },
      { action: "clear", path: "/etc/passwd", revision: empty.revision },
      { action: "clear", revision: "bad" },
      { action: "delete", revision: empty.revision },
    ]) {
      assert.match((await call("memory_manage", args)).error,
        /Invalid tool arguments/);
    }
    assert.match((await call("memory_read", { path: "/etc/passwd" })).error,
      /Invalid tool arguments/);
    const saved = await call("memory_manage", { action: "replace",
      text: "A preference.\n", revision: empty.revision });
    assert.equal(saved.action, "replace");
    assert.equal(Object.hasOwn(saved, "text"), false);
    assert.equal((await call("memory_read", {})).text, "A preference.\n");
    assert.match((await call("memory_manage", { action: "clear",
      revision: empty.revision })).error, /Memory changed/);
    await call("memory_manage", { action: "clear", revision: saved.revision });
    assert.deepEqual(await call("memory_read", {}), empty);
  });

for (const verbose of [false, true]) {
  test(`memory renderers hide content even when expanded (verbose=${verbose})`,
    () => {
      const keys = ["C64_VERBOSE", "C64_COMPATIBLE", "C64_HOST_OPTIONS"];
      const saved = keys.map((key) => process.env[key]);
      const tools: ToolDefinition[] = [];
      try {
        process.env.C64_VERBOSE = verbose ? "1" : "0";
        delete process.env.C64_COMPATIBLE;
        process.env.C64_HOST_OPTIONS = "{}";
        c64Extension({
          registerTool: (tool: ToolDefinition) => tools.push(tool),
          registerCommand: () => {}, on: () => () => {},
        } as unknown as ExtensionAPI);
      } finally {
        keys.forEach((key, index) => {
          if (saved[index] === undefined) delete process.env[key];
          else process.env[key] = saved[index];
        });
      }
      const secret = "fixture-only-bbs-password";
      const memoryTools = tools.filter((tool) =>
        tool.name.startsWith("memory_"));
      assert.equal(memoryTools.length, 2);
      for (const tool of memoryTools) {
        for (const expanded of [false, true]) {
          const call = tool.renderCall!({ action: "replace", text: secret,
            revision: "a".repeat(64) }, {} as any, { expanded } as any);
          const result = tool.renderResult!({
            content: [{ type: "text", text: secret }], details: {},
          }, {} as any, {} as any, { expanded } as any);
          assert.ok(call);
          assert.ok(result);
          const rendered = [...call.render(100), ...result.render(100)]
            .join("\n");
          assert.ok(!rendered.includes(secret));
          if (expanded || verbose) {
            assert.match(rendered, /private content hidden/);
          }
        }
      }
    });
}
