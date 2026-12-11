import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BundledSkills, bundledSkills, skillCatalog } from "../skills.ts";

async function temporary(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "c64-skills-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "sid-wizard"));
  return root;
}

test("bundled catalog routes tasks without exposing paths", async () => {
  assert.deepEqual(Object.keys(bundledSkills),
    ["microtown-bbs", "sidplay64", "sid-wizard"]);
  assert.match(skillCatalog, /Before a matching task, use read_skill/);
  assert.match(skillCatalog, /sid-wizard:.*SID-Wizard/);
  assert.ok(!skillCatalog.includes(import.meta.dirname));

  const result = await new BundledSkills().read("sid-wizard");

  assert.equal(result.skill_id, "sid-wizard");
  assert.match(result.text, /# SID-Wizard music creation/);
  assert.match(result.text, /Pattern Size is compressed byte usage/);
  assert.match(result.text, /Read the bookshelf manual first/);
  assert.ok(Buffer.byteLength(result.text) <= 32 * 1024);
});

test("Microtown skill loads the connection and input workflow", async () => {
  assert.match(skillCatalog, /microtown-bbs:.*Microtown BBS/);

  const result = await new BundledSkills().read("microtown-bbs");

  assert.equal(result.skill_id, "microtown-bbs");
  assert.match(result.text, /ATDTmicrotownbbs\.com:6400/);
  assert.match(result.text, /Baud Rate: \*\*1200\*\*/);
  assert.match(result.text, /duration_ms:100/);
  assert.ok(result.text.includes("Credentials are not included"));
  assert.ok(!/^- (Username|Account number|Password):/m.test(result.text));
  assert.ok(Buffer.byteLength(result.text) <= 32 * 1024);
});

test("SIDPLAY64 skill loads playback and low-silence guidance", async () => {
  assert.match(skillCatalog, /sidplay64:.*SIDPLAY64/);

  const result = await new BundledSkills().read("sidplay64");

  assert.equal(result.skill_id, "sidplay64");
  assert.match(result.text, /# SIDPLAY64 operation/);
  assert.match(result.text, /Changing folders does interrupt playback/);
  assert.match(result.text, /already loaded directory/);
  assert.match(result.text, /matching the second chip's configured base/);
  assert.match(result.text, /Mirrored chips do\s+not provide independent/);
  assert.ok(Buffer.byteLength(result.text) <= 32 * 1024);
});

test("only fixed skill IDs can be read; content is cached per loader",
  async (t) => {
    const root = await temporary(t);
    const path = join(root, "sid-wizard/SKILL.md");
    const skills = new BundledSkills(root);
    await writeFile(path, "# Trusted instructions\n");

    for (const id of ["../private", "/etc/passwd", "https://example.com",
      "__proto__", "constructor", "sid-wizard/SKILL.md", ""]) {
      await assert.rejects(skills.read(id), /Unknown bundled skill ID/);
    }
    assert.equal((await skills.read("sid-wizard")).text,
      "# Trusted instructions\n");

    await writeFile(path, "# Updated instructions\n");

    assert.equal((await skills.read("sid-wizard")).text,
      "# Trusted instructions\n");
    assert.equal((await new BundledSkills(root).read("sid-wizard")).text,
      "# Updated instructions\n");
  });

test("skill reads reject missing, redirected, or non-regular files",
  async (t) => {
    const root = await temporary(t);
    const folder = join(root, "sid-wizard");
    const path = join(folder, "SKILL.md");
    const outside = join(root, "private");
    await writeFile(outside, "Private text must not be exposed");

    await assert.rejects(new BundledSkills(root).read("sid-wizard"),
      /unavailable/);
    await symlink(outside, path);
    await assert.rejects(new BundledSkills(root).read("sid-wizard"),
      /unavailable/);

    await rm(path);
    await mkdir(path);
    await assert.rejects(new BundledSkills(root).read("sid-wizard"),
      /regular text file/);

    await rm(folder, { recursive: true });
    await symlink(root, folder);
    await assert.rejects(new BundledSkills(root).read("sid-wizard"),
      /unavailable/);

    const alias = join(root, "alias");
    await symlink(root, alias);
    await assert.rejects(new BundledSkills(alias).read("sid-wizard"),
      /unavailable/);
  });

test("skill reads bound bytes and lines and require nonempty UTF-8 text",
  async (t) => {
    const root = await temporary(t);
    const path = join(root, "sid-wizard/SKILL.md");

    for (const raw of ["", " \n", "bad\0text", Buffer.from([255]),
      Buffer.alloc(32 * 1024 + 1, 65), "line\n".repeat(1000)]) {
      await writeFile(path, raw);

      await assert.rejects(new BundledSkills(root).read("sid-wizard"),
        /Bundled skill must be/);
    }

    await writeFile(path, "A".repeat(32 * 1024));

    assert.equal((await new BundledSkills(root).read("sid-wizard"))
      .text.length, 32 * 1024);
  });
