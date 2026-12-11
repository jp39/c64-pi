import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { chmod, link, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink,
  writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Skills, skillCatalog, skillCountLimit } from "../skills.ts";
import { createTools } from "../tools.ts";
import { Bookshelf } from "../manuals.ts";
import { Controller } from "../controller.ts";
import { Memory } from "../memory.ts";

function text(id = "test-workflow", description = "A verified workflow.",
  body = "# Procedure\n\nCheck the screen.\n") {
  return `---\nname: ${id}\ndescription: ${JSON.stringify(description)}` +
    `\n---\n\n${body}`;
}

async function temporary(t: TestContext, initialize = true) {
  const profile = await mkdtemp(join(tmpdir(), "c64-skills-test-"));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const skills = new Skills(profile);
  if (initialize) await skills.initialize();
  return { profile, skills, root: join(profile, "skills") };
}

test("new collections start empty and advertise only private skills",
  async (t) => {
    const { profile, skills, root } = await temporary(t);

    assert.deepEqual(await skills.list(), []);
    assert.deepEqual(await readdir(root), []);
    await skills.manage({ action: "create", skill_id: "test-workflow",
      text: text() });
    const list = await skills.list();
    const catalog = skillCatalog(list);

    assert.deepEqual(list.map((skill) => skill.skill_id), ["test-workflow"]);
    assert.match(catalog, /Before a matching task, use read_skill/);
    assert.ok(!catalog.includes("Check the screen"));
    assert.ok(!catalog.includes(profile));
    assert.ok(!catalog.includes(import.meta.dirname));
    const skill = await skills.read("test-workflow");
    assert.equal(skill.skill_id, "test-workflow");
    assert.match(skill.revision, /^[0-9a-f]{64}$/);
    assert.equal((await lstat(join(root, "test-workflow", "SKILL.md")))
      .mode & 0o777, 0o600);
    assert.equal((await lstat(root)).mode & 0o777, 0o700);
  });

test("edits and deletions survive restart, including an empty collection",
  async (t) => {
    const { profile, skills, root } = await temporary(t);
    for (const id of ["test-workflow", "other-workflow"]) {
      await skills.manage({ action: "create", skill_id: id, text: text(id) });
    }
    const old = await skills.read("test-workflow");
    const edited = text("test-workflow", "Improved workflow.");

    await skills.manage({ action: "update", skill_id: "test-workflow",
      revision: old.revision, text: edited });
    const removed = await skills.read("other-workflow");
    await skills.manage({ action: "delete", skill_id: "other-workflow",
      revision: removed.revision });
    const restarted = new Skills(profile);
    await restarted.initialize();

    assert.equal((await restarted.read("test-workflow")).text, edited);
    assert.equal((await skills.read("test-workflow")).text, edited);
    assert.equal((await restarted.list()).length, 1);
    await assert.rejects(restarted.read("other-workflow"));
    await assert.rejects(lstat(join(root, "other-workflow")),
      { code: "ENOENT" });

    for (const skill of await restarted.list()) {
      await restarted.manage({ action: "delete", ...skill });
    }
    await new Skills(profile).initialize();

    assert.deepEqual(await skills.list(), []);
  });

test("unsafe initialization fails; existing learned skills stay unchanged",
  async (t) => {
    const { profile, root } = await temporary(t, false);
    const skills = new Skills(profile);
    await writeFile(root, "Not a directory.");

    await assert.rejects(skills.initialize(), /directories/);
    assert.equal(await readFile(root, "utf8"), "Not a directory.");
    assert.deepEqual(await readdir(profile), ["skills"]);

    await rm(root);
    await mkdir(join(root, "test-workflow"), { recursive: true, mode: 0o700 });
    await writeFile(join(root, "test-workflow", "SKILL.md"), text());
    await skills.initialize();

    assert.equal((await skills.read("test-workflow")).text, text());
    assert.equal((await skills.list()).length, 1);
  });

test("create persists; duplicate and stale changes never overwrite",
  async (t) => {
    const { profile, skills } = await temporary(t);
    const id = "test-workflow";
    await skills.manage({ action: "create", skill_id: id, text: text() });
    const original = await skills.read(id);
    const second = new Skills(profile);

    await assert.rejects(second.manage({ action: "create", skill_id: id,
      text: text() }), /already exists/);
    await second.manage({ action: "update", skill_id: id,
      revision: original.revision, text: text(id, "New description.") });
    for (const action of ["update", "delete"] as const) {
      await assert.rejects(skills.manage({ action, skill_id: id,
        revision: original.revision, text: text() }), /changed/);
    }
    assert.equal((await skills.read(id)).description, "New description.");
    assert.match(skillCatalog(await second.list()), /New description/);
    assert.ok(!skillCatalog(await second.list()).includes("Check the screen"));
  });

test("skill IDs and documents are validated before any file is changed",
  async (t) => {
    const { skills, root } = await temporary(t);
    const before = await readdir(root);
    for (const id of ["../private", "/etc/passwd", "https://example.com",
      "__proto__", "test-workflow/SKILL.md", "", "UPPER", "a--b",
      "a".repeat(65)]) {
      await assert.rejects(skills.read(id));
      await assert.rejects(skills.manage({ action: "create", skill_id: id,
        text: text(id) }), /Invalid skill ID/);
    }
    for (const raw of ["", " \n", "bad\0text", "bad\x1b[0m",
      "bad\ud800", "A".repeat(32769), "line\n".repeat(1000),
      text("other-id"), text("test-workflow", "A".repeat(257)),
      text("test-workflow", "two\nlines"),
      text("test-workflow", "Description.", " ")]) {
      await assert.rejects(skills.manage({ action: "create",
        skill_id: "test-workflow", text: raw }), /Skill/);
    }
    assert.deepEqual(await readdir(root), before);
  });

test("UTF-8 description bytes and CRLF documents are handled explicitly",
  async (t) => {
    const { skills } = await temporary(t);
    const id = "test-workflow";
    await assert.rejects(skills.manage({ action: "create", skill_id: id,
      text: text(id, "é".repeat(129)) }), /256 UTF-8 bytes/);
    const raw = text(id, "é".repeat(128)).replaceAll("\n", "\r\n");

    await skills.manage({ action: "create", skill_id: id, text: raw });

    assert.equal((await skills.read(id)).text, raw);
    const list = await skills.list();
    assert.equal(list.find((entry) => entry.skill_id === id)!.description,
      "é".repeat(128));
    assert.ok(Buffer.byteLength(JSON.stringify(list)) < 50 * 1024);
  });

test("reads reject symlinks, hard links, non-UTF8, and nonregular files",
  async (t) => {
    const { profile, skills, root } = await temporary(t);
    await skills.manage({ action: "create", skill_id: "test-workflow",
      text: text() });
    const path = join(root, "test-workflow/SKILL.md");
    const outside = join(profile, "private");
    await writeFile(outside, "Private text must not be exposed");
    await rm(path);
    await symlink(outside, path);

    await assert.rejects(skills.read("test-workflow"), /storage unavailable/);
    await assert.rejects(skills.manage({ action: "create",
      skill_id: "new-skill", text: text("new-skill") }));
    assert.equal(await readFile(outside, "utf8"),
      "Private text must not be exposed");
    await rm(path);
    await link(outside, path);
    await assert.rejects(skills.read("test-workflow"), /hard link/);
    await rm(path);
    await mkdir(path);
    await assert.rejects(skills.read("test-workflow"), /regular/);
    await rm(path, { recursive: true });
    await writeFile(path, Buffer.from([255]));
    await assert.rejects(skills.read("test-workflow"), /UTF-8/);

    await rm(join(root, "test-workflow"), { recursive: true });
    await symlink(profile, join(root, "test-workflow"));
    await assert.rejects(skills.read("test-workflow"), /symlinks/);
    await rm(root, { recursive: true });
    await symlink(profile, root);
    await assert.rejects(skills.initialize(), /symlinks/);
    await assert.rejects(skills.list(), /symlinks/);

    const alias = join(profile, "alias");
    await symlink(profile, alias);
    await assert.rejects(new Skills(alias).initialize(), /symlinks/);
  });

test("manual edits are read fresh and extra files block deletion",
  async (t) => {
    const { skills, root } = await temporary(t);
    await skills.manage({ action: "create", skill_id: "test-workflow",
      text: text() });
    const skill = await skills.read("test-workflow");
    const path = join(root, "test-workflow/SKILL.md");
    await writeFile(path, text("test-workflow", "Manually refined."));

    assert.equal((await skills.read("test-workflow")).description,
      "Manually refined.");
    await assert.rejects(skills.manage({ action: "delete",
      skill_id: "test-workflow", revision: skill.revision }), /changed/);
    await writeFile(join(root, "test-workflow/keep-me"), "Operator data");
    const current = await skills.read("test-workflow");
    await assert.rejects(skills.manage({ action: "delete",
      skill_id: "test-workflow", revision: current.revision }), /extra files/);

    assert.equal((await skills.read("test-workflow")).revision,
      current.revision);
  });

test("cross-process lock and private-profile checks refuse unsafe access",
  async (t) => {
    const { profile, skills } = await temporary(t);
    await mkdir(join(profile, ".skills-lock"));

    await assert.rejects(new Skills(profile).initialize(), /Skills busy/);
    await assert.rejects(skills.list(), /Skills busy/);
    await assert.rejects(skills.manage({ action: "create",
      skill_id: "test-workflow", text: text() }), /Skills busy/);
    await rm(join(profile, ".skills-lock"), { recursive: true });
    assert.equal((await skills.list()).length, 0);

    await chmod(profile, 0o755);
    await assert.rejects(skills.list(), /owner-only/);
    await chmod(profile, 0o700);
  });

test("skill count and complete document size are bounded", async (t) => {
  const { skills, root } = await temporary(t);
  for (let i = 0; i < skillCountLimit; i++) {
    const id = `workflow-${i}`;
    await mkdir(join(root, id));
    await writeFile(join(root, id, "SKILL.md"), text(id));
  }
  assert.equal((await skills.list()).length, skillCountLimit);
  await assert.rejects(skills.manage({ action: "create",
    skill_id: "test-workflow", text: text() }), /limit reached/);

  const header = text("workflow-0", "Bounded.", "");
  const path = join(root, "workflow-0/SKILL.md");
  await writeFile(path, header + "A".repeat(32768 - header.length));
  assert.equal((await skills.read("workflow-0")).text.length, 32768);
  await writeFile(path, "A".repeat(32769));
  await assert.rejects(skills.read("workflow-0"), /exceeds/);
  await writeFile(path, text("workflow-0", "Bounded.", "line\n".repeat(1000)));
  await assert.rejects(skills.read("workflow-0"), /1000 lines/);
});

test("skill tools work without a host and reject unsafe argument shapes",
  async (t) => {
    const { profile, skills } = await temporary(t);
    const tools = createTools(new Controller("must-not-connect"),
      new Bookshelf("unused"), () => assert.fail("No host calls"), skills,
      new Memory(profile));
    const call = async (name: string, args: unknown) => {
      const output = await tools.find((tool) => tool.name === name)!
        .execute("id", args as never, undefined, undefined, {} as any);
      return JSON.parse((output.content[0] as { text: string }).text);
    };

    assert.deepEqual(await call("list_skills", {}), []);
    await call("skill_manage", { action: "create",
      skill_id: "test-workflow", text: text() });
    assert.equal((await call("list_skills", {})).length, 1);
    const old = await call("read_skill", { skill_id: "test-workflow" });
    const changed = await call("skill_manage", { action: "update",
      skill_id: "test-workflow", revision: old.revision,
      text: text("test-workflow") });
    assert.equal(changed.action, "update");
    assert.equal((await call("read_skill", { skill_id: "test-workflow" })).text,
      text("test-workflow"));
    for (const args of [
      { action: "create", skill_id: "test-workflow", text: text(),
        path: "/etc/passwd" },
      { action: "update", skill_id: "test-workflow", text: text() },
      { action: "delete", skill_id: "test-workflow" },
      { action: "delete", skill_id: "test-workflow", revision: old.revision,
        text: "Unexpected" },
    ]) {
      assert.match((await call("skill_manage", args)).error,
        /Invalid tool arguments/);
    }
  });
