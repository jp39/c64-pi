import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadResidentConfig, resolveHostBinary } from "../config.ts";

async function directory(t: any) {
  const root = await mkdtemp(join(tmpdir(), "c64-config-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("resident config accepts an optional absolute binary", async (t) => {
  const root = await directory(t);
  assert.deepEqual(await loadResidentConfig(root), {});

  const config = { host: { binary: join(root, "a host") } };
  await writeFile(join(root, "resident.json"), JSON.stringify(config));

  assert.deepEqual(await loadResidentConfig(root), config);
});

test("invalid config and redirected files fail explicitly", async (t) => {
  const root = await directory(t);
  const file = join(root, "resident.json");
  for (const config of [null, [], { host: [] }, { host: null },
    { host: { binary: "" } }, { host: { binary: "./c64-host" } },
    { host: { binary: "~/bin/c64-host" } }, { host: { binary: 1 } }]) {
    await writeFile(file, JSON.stringify(config));
    await assert.rejects(loadResidentConfig(root), /Invalid resident.json/);
  }
  await writeFile(file, "not JSON");
  await assert.rejects(loadResidentConfig(root), /Invalid resident.json/);
  await writeFile(file, " ".repeat(65537));
  await assert.rejects(loadResidentConfig(root), /64 KiB/);
  await rm(file);
  await symlink(join(root, "other"), file);
  await assert.rejects(loadResidentConfig(root), /Cannot open/);
});

test("PATH default ignores cwd and override never falls back", async (t) => {
  const root = await directory(t);
  const bin = join(root, "bin");
  await mkdir(bin);
  const binary = join(bin, "c64-host");
  await writeFile(binary, "#!/bin/sh\nexit 0\n", { mode: 0o700 });

  assert.equal(await resolveHostBinary(undefined, `:.:${bin}`), binary);
  await assert.rejects(resolveHostBinary(undefined, ":."), /Install/);
  await assert.rejects(resolveHostBinary(join(root, "missing"), bin),
    /Configured host.binary/);
  await assert.rejects(resolveHostBinary(bin, bin), /executable file/);
  await assert.rejects(resolveHostBinary(`${binary} --mute`, bin),
    /executable file/);

  const unusual = join(root, "host ; literal $name");
  await writeFile(unusual, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  assert.equal(await resolveHostBinary(unusual, ""), unusual);

  // Resource lookup must follow the actual executable, not its PATH alias.
  const alias = join(root, "host-link");
  await symlink(binary, alias);
  assert.equal(await resolveHostBinary(alias, ""), binary);
});
