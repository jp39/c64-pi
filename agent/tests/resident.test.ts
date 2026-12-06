// Exercise the actual launcher/extension/provider boundary, without VICE.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { apiFixture } from "./fixture.ts";

const root = resolve(import.meta.dirname, "../..");
const toolNames = ["power_on", "power_off", "power_status", "observe",
  "type", "keys", "joystick", "list_disks", "insert_disk", "eject_disk",
  "reset", "status", "wait", "list_manuals", "search_manual", "read_manual"];

async function resident(t: TestContext, url: string) {
  const directory = await mkdtemp(join(tmpdir(), "c64-resident-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const prompt = "A quiet evening with the computer.\n";
  const path = join(directory, "story.md");
  await writeFile(path, prompt);
  const child = spawn("./scripts/c64-pi", [
    "--agent-dir", join(directory, "profile"), "--socket",
    join(directory, "absent.sock"), "--attach", "--ephemeral", "--print",
    "--system-prompt", path, "--model", "fixture", "--base-url", url,
    "--token-env", "C64_FIXTURE_TOKEN", "--task", "Check the power state.",
  ], { cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, C64_FIXTURE_TOKEN: "fixture-secret",
      OPENAI_API_KEY: "inherited-private-key",
      PI_APPEND_SYSTEM_PROMPT: "inherited-private-context" } });
  let output = "";
  child.stdout.on("data", (part) => { output += part; });
  child.stderr.on("data", (part) => { output += part; });
  // Kill the entire disposable process group if Pi or its launcher hangs.
  const kill = () => {
    try { process.kill(-child.pid!, "SIGKILL"); }
    catch (error: any) { if (error.code !== "ESRCH") throw error; }
  };
  const timer = setTimeout(kill, 30000);
  try {
    const [code, signal] = await once(child, "close");
    assert.equal(signal, null, output);
    return { code, output, prompt, directory };
  } finally {
    clearTimeout(timer);
    kill();
  }
}

for (const status of [400, 429]) {
  test(`stock Pi reports HTTP ${status} without retry or private body`,
    async (t) => {
      const message = `Fixture rejection ${status}`;
      const api = await apiFixture(() => ({ status, body: {
        error: { message, type: "fixture_error", code: "fixture_rejection" },
        access_token: "private-response-token", reasoning: "private-body",
      } }));
      t.after(api.close);

      const { code, output } = await resident(t, api.url);

      assert.notEqual(code, 0, output);
      assert.deepEqual(api.failures, []);
      assert.equal(api.requests.length, 1);
      assert.ok(output.includes(message), output);
      for (const secret of ["private-response-token", "private-body",
        "fixture-secret", "inherited-private-key"]) {
        assert.ok(!output.includes(secret), output);
      }
    });
}

test("stock Pi sends only the character and fixed tools, without booting",
  async (t) => {
    const api = await apiFixture((_body, turn) => turn === 1 ?
      [{ name: "power_status", args: {} }] : []);
    t.after(api.close);

    const { code, output, prompt, directory } = await resident(t, api.url);

    assert.equal(code, 0, output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 2);
    for (const body of api.requests) {
      const systems = body.messages.filter((m: any) => m.role === "system");
      assert.equal(systems.length, 1);
      assert.equal(systems[0].content, prompt);
      assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
        toolNames);
      const powerOn = body.tools.find((tool: any) =>
        tool.function.name === "power_on").function;
      assert.deepEqual(powerOn.parameters.required, ["firmware"]);
      const serialized = JSON.stringify(body);
      for (const privateText of [root, directory, "fixture-secret",
        "inherited-private-key", "inherited-private-context"]) {
        assert.ok(!serialized.includes(privateText), privateText);
      }
    }
    const result = api.requests[1].messages.find((m: any) => m.role === "tool");
    const status = JSON.parse(result.content);
    assert.equal(status.state, "off");
    assert.equal(status.firmware, null);
    assert.equal(Object.hasOwn(status, "default_firmware"), false);
    assert.ok(status.available_firmware.includes("stock"));
  });
