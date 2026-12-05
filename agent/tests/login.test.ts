import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installationId, main } from "../cli.ts";

// Exercise the SDK's UUID contract without starting OAuth or reading tokens.
test("installation identity uses a bare UUID and survives repeated logins",
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "c64-login-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const id = await installationId(dir);

    assert.match(id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.equal(await installationId(dir), id);
    assert.equal(await readFile(join(dir, "device-id"), "utf8"), id);
  });

test("legacy URN identity is normalized, not regenerated", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "c64-login-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const id = "12345678-1234-1234-1234-123456789abc";
  const path = join(dir, "device-id");
  await writeFile(path, `urn:uuid:${id}\n`);

  assert.equal(await installationId(dir), id);
  assert.equal(await readFile(path, "utf8"), `urn:uuid:${id}\n`);
  await writeFile(path, "not-an-installation-id");
  await assert.rejects(installationId(dir), /expected a UUID/);
});

test("unknown CLI options report the typo before login", async (t) => {
  const messages: string[] = [];
  t.mock.method(console, "error", (...parts: unknown[]) => {
    messages.push(parts.join(" "));
  });

  assert.equal(await main(["login", "--provided", "openai"]), 1);
  assert.match(messages.join("\n"), /--provided/);
  assert.match(messages.join("\n"), /Use --provider/);
  assert.ok(!messages.join("\n").includes("host connection"));
});
