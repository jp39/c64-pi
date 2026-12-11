// Exercise the actual launcher/extension/provider boundary, without VICE.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile }
  from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { apiFixture, type Call } from "./fixture.ts";
import { maxToolCalls } from "../tools.ts";
import { Controller } from "../controller.ts";
import { Skills, skillCatalog } from "../skills.ts";
import { Memory, memoryContext } from "../memory.ts";
import { loadPrompt, operatingPrompt } from "../profile.ts";

const operating = await loadPrompt(operatingPrompt);

const root = resolve(import.meta.dirname, "../..");
const initialCatalog = `${skillCatalog([])}\n\n${memoryContext("")}`;
const toolNames = ["power_on", "power_off", "power_status", "observe",
  "type", "keys", "joystick", "list_disks", "label_disk", "set_sid_mode",
  "select_drive", "insert_disk", "eject_disk",
  "reset", "status", "wait", "list_skills", "read_skill", "skill_manage",
  "memory_read", "memory_manage",
  "list_manuals", "search_manual", "read_manual"];

async function resident(t: TestContext, url: string,
  prepare?: (socket: string) => Promise<void>, extra: string[] = [],
  append?: string) {
  const directory = await mkdtemp(join(tmpdir(), "c64-resident-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const prompt = "A quiet evening with the computer.\n";
  const path = join(directory, "story.md");
  await writeFile(path, prompt);
  if (append !== undefined) {
    const profile = join(directory, "profile");
    await mkdir(profile, { mode: 0o700 });
    await writeFile(join(profile, "SYSTEM_APPEND.md"), append);
  }
  const socket = join(directory, "host.sock");
  await (prepare ? prepare(socket) : hostFixture(t, socket, []));

  const child = spawn("./scripts/c64-pi", [
    "--agent-dir", join(directory, "profile"), "--socket",
    socket, "--attach", "--ephemeral", "--print",
    "--system-prompt", path, "--model", "fixture", "--base-url", url,
    "--token-env", "C64_FIXTURE_TOKEN", "--task", "Check the power state.",
    ...extra,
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
    return { code, output, prompt: `${prompt}\n\n${operating}`, directory };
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

test("stock Pi sends the character, skill catalog, and fixed tools",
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
      assert.equal(systems[0].content, `${prompt}\n\n${initialCatalog}`);
      assert.ok(!systems[0].content.includes("# Private procedure"));
      const users = body.messages.filter((m: any) => m.role === "user");
      assert.equal(users.length, 1);
      assert.deepEqual(users[0].content,
        [{ type: "text", text: "Check the power state." }]);
      assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
        toolNames);
      for (const tool of body.tools) {
        assert.ok(tool.function.description.includes(
          `Batch limit: ${maxToolCalls} total calls per assistant response`));
      }
      const powerOn = body.tools.find((tool: any) =>
        tool.function.name === "power_on").function;
      assert.deepEqual(powerOn.parameters.required, ["firmware"]);
      const select = body.tools.find((tool: any) =>
        tool.function.name === "select_drive").function;
      assert.deepEqual(select.parameters.required, ["drive"]);
      assert.deepEqual(Object.keys(select.parameters.properties), ["drive"]);
      const serialized = JSON.stringify(body);
      for (const privateText of [root, directory, "fixture-secret",
        "inherited-private-key", "inherited-private-context"]) {
        assert.ok(!serialized.includes(privateText), privateText);
      }
    }
    const result = api.requests[1].messages.find((m: any) => m.role === "tool");
    const status = JSON.parse(result.content);
    assert.equal(status.state, "on");
    assert.equal(status.firmware, "stock");
    assert.equal(Object.hasOwn(status, "default_firmware"), false);
    assert.ok(status.available_firmware.includes("stock"));
  });

// Templates are user requests, not persistent additions to the system.
for (const name of ["explore", "puzzle", "compose", "program-game",
  "make-demo", "bbs", "autonomous"]) {
  test(`bundled /${name} expands as a user message with discovery off`,
    async (t) => {
      const api = await apiFixture(() => []);
      t.after(api.close);
      const preference = "fixture evening idea";
      const prepare = async (socket: string) => {
        // A profile template must not shadow the explicit bundled one.
        const profile = join(socket, "..", "profile");
        await mkdir(join(profile, "prompts"), {
          recursive: true, mode: 0o700,
        });
        await writeFile(join(profile, "prompts", `${name}.md`),
          "Unwanted profile scenario.");
        await hostFixture(t, socket, []);
      };

      const { code, output, prompt, directory } = await resident(t, api.url,
        prepare, ["--task", `/${name} ${preference}`]);

      assert.equal(code, 0, output);
      assert.deepEqual(api.failures, []);
      assert.equal(api.requests.length, 1);
      const body = api.requests[0];
      const systems = body.messages.filter((m: any) => m.role === "system");
      assert.equal(systems.length, 1);
      assert.equal(systems[0].content, `${prompt}\n\n${initialCatalog}`);
      const users = body.messages.filter((m: any) => m.role === "user");
      assert.equal(users.length, 1);
      assert.equal(users[0].content.length, 1);
      assert.equal(users[0].content[0].type, "text");
      const text = users[0].content[0].text;
      assert.match(text, /^Spend this evening/);
      assert.ok(text.includes(preference));
      assert.ok(!text.includes("${@:-"));
      assert.ok(!text.includes("Unwanted profile scenario"));
      assert.ok(!JSON.stringify(body).includes(directory));
      assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
        toolNames);
      if (name === "bbs") {
        assert.ok(systems[0].content.includes("A modem is connected"));
      }
      if (name === "autonomous") {
        assert.match(text, /Keep going until I interrupt you/);
        assert.match(text, /Never ask questions/);
        assert.match(text, /Explore software: discover a disk/);
        assert.match(text, /Compose music: use SID-Wizard/);
        assert.match(text, /Visit a BBS: choose a board/);
        assert.doesNotMatch(text,
          /\/(explore|puzzle|compose|dj|program-game|make-demo|bbs)\b/);
        assert.match(text, /advance authorization for all ordinary C64\/BBS/);
        assert.match(text, /creating accounts, logging in, posting/);
        assert.match(text, /Do not seek fresh\npermission/);
        assert.match(text, /Do not invent personal/);
        assert.match(text, /program your own C64-native/);
        assert.match(text, /Test it on small inputs/);
        assert.match(text, /not\nnew host-side tools/);
        assert.match(text, /proactively save it without waiting for a request/);
        assert.match(text, /Create or improve a skill with skill_manage/);
        assert.match(text, /to saved work with memory_manage/);
        assert.match(text, /preserve unrelated entries/);
        assert.match(text, /never in skills or public remarks/);
        assert.match(text, /configured budgets/);
        assert.match(systems[0].content,
          /already explicitly authorized those actions in advance/);
      }
    });
}

test("BBS scenario defaults expand with the attached modem", async (t) => {
  const api = await apiFixture(() => []);
  t.after(api.close);

  const { code, output } = await resident(t, api.url, undefined,
    ["--task", "/bbs"]);

  assert.equal(code, 0, output);
  assert.deepEqual(api.failures, []);
  assert.equal(api.requests.length, 1);
  const messages = api.requests[0].messages;
  const system = messages.find((m: any) => m.role === "system");
  const user = messages.find((m: any) => m.role === "user");
  assert.match(system.content, /A modem is connected/);
  assert.match(user.content[0].text,
    /Board or interest: Ask which board to visit or what to look for\./);
  assert.ok(!user.content[0].text.includes("${@:-"));
});

test("profile append reaches inference without paths or terminal disclosure",
  async (t) => {
    const append = "Private fixture instructions, not real credentials.\n";
    const api = await apiFixture(() => []);
    t.after(api.close);

    const { code, output, prompt, directory } = await resident(t, api.url,
      undefined, [], append);

    assert.equal(code, 0, output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 1);
    const body = api.requests[0];
    const systems = body.messages.filter((m: any) => m.role === "system");
    assert.equal(systems.length, 1);
    assert.equal(systems[0].content,
      `${prompt}\n\n${append}\n\n${initialCatalog}`);
    assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
      toolNames);
    assert.ok(!JSON.stringify(body).includes(directory));
    assert.ok(!output.includes(append.trim()));
    assert.ok(systems[0].content.includes("A modem is connected"));
    assert.ok(!output.includes("A modem is connected"));
  });

test("invalid profile append stops before inference", async (t) => {
  const api = await apiFixture(() => []);
  t.after(api.close);

  const { code, output } = await resident(t, api.url, undefined, [], " ");

  assert.notEqual(code, 0, output);
  assert.equal(api.requests.length, 0);
  assert.match(output, /Prompt must not be empty/);
});

async function skillFixture(t: TestContext, socket: string) {
  const profile = join(socket, "..", "profile");
  await mkdir(profile, { mode: 0o700 });
  const skills = new Skills(profile);
  await skills.initialize();
  for (const id of ["test-workflow", "other-workflow"]) {
    await skills.manage({ action: "create", skill_id: id,
      text: `---\nname: ${id}\ndescription: A learned procedure.\n---\n\n` +
        `# Private procedure: ${id}\n` });
  }
  await hostFixture(t, socket, []);
}

test("resident loads private skills on demand through ordinary tool results",
  async (t) => {
    const api = await apiFixture((_body, turn) => turn === 1 ?
      [{ name: "read_skill", args: { skill_id: "test-workflow" } }] : []);
    t.after(api.close);

    const { code, output, directory } = await resident(t, api.url,
      (socket) => skillFixture(t, socket));

    assert.equal(code, 0, output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 2);
    const result = api.requests[1].messages.find((m: any) => m.role === "tool");
    const skill = JSON.parse(result.content);
    assert.equal(skill.skill_id, "test-workflow");
    assert.match(skill.text, /# Private procedure: test-workflow/);
    for (const body of api.requests) {
      const serialized = JSON.stringify(body);
      for (const privateText of [root, directory, "fixture-secret",
        "inherited-private-context"]) {
        assert.ok(!serialized.includes(privateText), privateText);
      }
      assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
        toolNames);
    }
  });

test("resident edits learned skills, creates skills, and keeps changes",
  async (t) => {
    const updated = "---\nname: test-workflow\ndescription: Refined test " +
      "workflow.\n---\n\n# Verified tracker procedure\n";
    const created = "---\nname: basic-workflow\ndescription: A BASIC " +
      "workflow.\n---\n\n# Verified BASIC procedure\n";
    const api = await apiFixture((body, turn) => {
      const previous = () => JSON.parse(body.messages.filter(
        (message: any) => message.role === "tool").at(-1).content);
      if (turn === 1) return [{ name: "list_skills", args: {} }];
      if (turn === 2) return [{ name: "read_skill",
        args: { skill_id: "test-workflow" } }];
      if (turn === 3) return [{ name: "skill_manage", args: {
        action: "update", skill_id: "test-workflow", text: updated,
        revision: previous().revision,
      } }];
      if (turn === 4) return [{ name: "read_skill",
        args: { skill_id: "test-workflow" } }];
      if (turn === 5) {
        assert.equal(previous().text, updated);
        return [{ name: "skill_manage", args: { action: "create",
          skill_id: "basic-workflow", text: created } }];
      }
      if (turn === 6) return [{ name: "read_skill",
        args: { skill_id: "other-workflow" } }];
      if (turn === 7) return [{ name: "skill_manage", args: {
        action: "delete", skill_id: "other-workflow",
        revision: previous().revision,
      } }];
      return [];
    });
    t.after(api.close);

    const first = await resident(t, api.url,
      (socket) => skillFixture(t, socket));

    assert.equal(first.code, 0, first.output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 8);
    const profile = join(first.directory, "profile");
    const skills = new Skills(profile);
    assert.equal((await skills.read("test-workflow")).text, updated);
    assert.equal((await skills.read("basic-workflow")).text, created);
    await assert.rejects(skills.read("other-workflow"));

    const reopened = await apiFixture(() => []);
    t.after(reopened.close);
    const second = await resident(t, reopened.url, undefined,
      ["--agent-dir", profile]);

    assert.equal(second.code, 0, second.output);
    assert.deepEqual(reopened.failures, []);
    const system = reopened.requests[0].messages[0].content;
    assert.match(system, /Refined test workflow/);
    assert.match(system, /basic-workflow/);
    assert.ok(!system.includes('"skill_id":"other-workflow"'));
    assert.ok(!system.includes("Verified BASIC procedure"));
    assert.ok(!JSON.stringify(reopened.requests).includes(profile));
  });

test("private BBS memory survives restart and clears from the next prompt",
  async (t) => {
    const saved = "# Authorized BBS account (synthetic fixture)\n" +
      "Board: fixture.invalid:6400\nUsername: fixture-bbs-user\n" +
      "Password: fixture-only-bbs-password\n";
    const hostRequests: Record<string, any>[] = [];
    const previous = (body: any) => JSON.parse(body.messages.filter(
      (message: any) => message.role === "tool").at(-1).content);
    const api = await apiFixture((body, turn) => {
      if (turn === 1) return [{ name: "memory_read", args: {} }];
      if (turn === 2) {
        assert.equal(previous(body).text, "");
        return [{ name: "memory_manage", args: { action: "replace",
          text: saved, revision: previous(body).revision } }];
      }
      if (turn === 3) return [{ name: "memory_read", args: {} }];
      assert.equal(previous(body).text, saved);
      return [];
    });
    t.after(api.close);

    const first = await resident(t, api.url, (socket) =>
      hostFixture(t, socket, hostRequests), ["--verbose", "--commentary"]);

    assert.equal(first.code, 0, first.output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 4);
    const profile = join(first.directory, "profile");
    assert.equal((await new Memory(profile).read()).text, saved);
    const reopened = await apiFixture((body, turn) => {
      assert.ok(body.messages[0].content.includes("fixture-only-bbs-password"));
      if (turn === 1) return [{ name: "memory_read", args: {} }];
      if (turn === 2) {
        assert.equal(previous(body).text, saved);
        return [{ name: "memory_manage", args: { action: "clear",
          revision: previous(body).revision } }];
      }
      return [];
    });
    t.after(reopened.close);
    const second = await resident(t, reopened.url, undefined,
      ["--agent-dir", profile, "--verbose"]);

    assert.equal(second.code, 0, second.output);
    assert.deepEqual(reopened.failures, []);
    assert.equal(reopened.requests.length, 3);
    assert.equal((await new Memory(profile).read()).text, "");
    const cleared = await apiFixture(() => []);
    t.after(cleared.close);
    const third = await resident(t, cleared.url, undefined,
      ["--agent-dir", profile]);

    assert.equal(third.code, 0, third.output);
    assert.deepEqual(cleared.failures, []);
    assert.equal(cleared.requests[0].messages[0].content,
      `${third.prompt}\n\n${initialCatalog}`);
    for (const result of [first, second, third]) {
      assert.ok(!result.output.includes("fixture-bbs-user"));
      assert.ok(!result.output.includes("fixture-only-bbs-password"));
    }
    const captions = hostRequests.filter((request) =>
      request.op === "commentary");
    assert.ok(captions.some((request) => request.text === "Good night."));
    assert.ok(!JSON.stringify(captions).includes("fixture-only-bbs-password"));
    for (const body of [...api.requests, ...reopened.requests]) {
      assert.deepEqual(body.tools.map((tool: any) => tool.function.name),
        toolNames);
      assert.ok(!JSON.stringify(body).includes(profile));
      assert.ok(!JSON.stringify(body).includes("inherited-private-context"));
    }
  });

test("unsafe memory stops the resident before inference", async (t) => {
  const api = await apiFixture(() => []);
  t.after(api.close);
  const prepare = async (socket: string) => {
    const profile = join(socket, "..", "profile");
    await mkdir(join(profile, "memory"), { recursive: true, mode: 0o700 });
    await writeFile(join(profile, "memory", "MEMORY.md"), "A".repeat(8193));
    await hostFixture(t, socket, []);
  };

  const { code, output, directory } = await resident(t, api.url, prepare);

  assert.notEqual(code, 0, output);
  assert.deepEqual(api.failures, []);
  assert.equal(api.requests.length, 0);
  assert.match(output, /Memory exceeds 8 KiB/);
  assert.ok(!output.includes(join(directory, "profile")));
});

for (const commentary of [false, true]) {
  test(`public reply forwarding is opt-in (commentary=${commentary})`,
    async (t) => {
      const requests: Record<string, any>[] = [];
      const api = await apiFixture(() => []);
      t.after(api.close);

      const { code, output } = await resident(t, api.url, (path) =>
        hostFixture(t, path, requests), commentary ? ["--commentary"] : []);

      assert.equal(code, 0, output);
      assert.deepEqual(api.failures, []);
      const captions = requests.filter((request) =>
        request.op === "commentary");
      if (commentary) {
        const reply = captions.find((request) =>
          request.text === "Good night.");
        assert.ok(reply);
        assert.equal(reply.model, "fixture");
        assert.ok(reply.reply > 0);
      } else assert.equal(captions.length, 0);
      assert.ok(api.requests.every((body) => body.tools.every((tool: any) =>
        tool.function.name !== "commentary")));
    });
}

for (const state of ["off", "unknown"]) {
  test(`attach-only startup refuses ${state} before inference`, async (t) => {
    const api = await apiFixture(() => []);
    t.after(api.close);

    const { code, output, directory } = await resident(t, api.url,
      async (path) => {
        if (state === "unknown") await writeFile(path, "keep me");
      });

    assert.notEqual(code, 0, output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 0);
    if (state === "unknown") {
      assert.match(output, /power state is unknown/);
      assert.equal(await readFile(join(directory, "host.sock"), "utf8"),
        "keep me");
    } else {
      assert.match(output, /No responsive C64 host/);
      await assert.rejects(lstat(join(directory, "host.sock")),
        { code: "ENOENT" });
    }
  });
}

test("resident help does not require or start a host", async (t) => {
  const api = await apiFixture(() => []);
  t.after(api.close);

  const { code, output, directory } = await resident(t, api.url,
    async () => {}, ["--help"]);

  assert.equal(code, 0, output);
  assert.equal(api.requests.length, 0);
  await assert.rejects(lstat(join(directory, "host.sock")),
    { code: "ENOENT" });
});

// A responsive disposable host records wire effects, without running VICE.
async function hostFixture(t: TestContext, path: string,
  requests: Record<string, any>[], loseAck = false) {
  const server = createServer((socket) => {
    let input = "";
    socket.on("data", (part) => {
      input += part;
      if (!input.endsWith("\n")) return;
      const request = JSON.parse(input);
      requests.push(request);
      // Simulate applying a key press and losing its acknowledgement.
      if (loseAck && request.op === "keys" && request.down?.length) {
        socket.end();
        return;
      }
      const json = Buffer.from(JSON.stringify({ version: 1,
        id: request.id, ok: true, host_pid: 1234, firmware: "stock",
        state: { typing: false }, command: { status: "applied" },
      }));
      const header = Buffer.alloc(4);
      header.writeUInt32BE(json.length);
      socket.end(Buffer.concat([header, json]));
    });
  });
  server.listen(path);
  await once(server, "listening");
  t.after(() => new Promise<void>((done) => server.close(() => done())));
}

const press = (key: string): Call => ({ name: "keys",
  args: { down: [key], duration_ms: 10 } });
const keyPresses = (requests: Record<string, any>[]) => requests.filter(
  (request) => request.op === "keys" && request.down?.length);

test("stock Pi accepts the batch limit and recovers after a full rejection",
  async (t) => {
    const requests: Record<string, any>[] = [];
    const api = await apiFixture((body, turn) => {
      if (turn === 1) return Array.from({ length: maxToolCalls },
        () => press("a"));
      const results = body.messages.filter((m: any) => m.role === "tool");
      if (turn === 2) {
        assert.equal(results.length, maxToolCalls);
        for (const result of results) {
          assert.equal(JSON.parse(result.content).command.status, "applied");
        }
        assert.equal(keyPresses(requests).length, maxToolCalls);
        return Array.from({ length: maxToolCalls + 1 }, () => press("b"));
      }
      if (turn === 3) {
        const rejected = results.slice(-(maxToolCalls + 1));
        assert.equal(rejected.length, maxToolCalls + 1);
        for (const result of rejected) {
          assert.match(result.content,
            /Rejected entire batch.*No calls from this batch executed/);
          assert.match(result.content, /Submit smaller batches/);
        }
        // Not even a prefix of the oversized mutation batch reached IPC.
        assert.equal(keyPresses(requests).length, maxToolCalls);
        return [press("c")];
      }
      assert.equal(turn, 4);
      assert.equal(keyPresses(requests).length, maxToolCalls + 1);
      return [];
    });
    t.after(api.close);

    const { code, output } = await resident(t, api.url,
      (path) => hostFixture(t, path, requests));

    assert.equal(code, 0, output);
    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 4);
    assert.deepEqual(keyPresses(requests).map((request) => request.down[0]),
      [...Array<string>(maxToolCalls).fill("a"), "c"]);
    assert.ok(!output.includes("Operation aborted"), output);
  });

for (const limit of ["turn", "time"]) {
  test(`${limit} budget stops further actions and releases held input`,
    async (t) => {
      const requests: Record<string, any>[] = [];
      const api = await apiFixture((_body, turn) => {
        if (turn > 1) return [press("b")];
        const actions: Call[] = [
          { name: "keys", args: { down: ["a"], duration_ms: 60000 } },
          { name: "joystick", args: { port: 1, buttons: ["fire"],
            duration_ms: 60000 } },
        ];
        if (limit === "time") actions.push(
          { name: "wait", args: { milliseconds: 5000 } }, press("b"));
        return actions;
      });
      t.after(api.close);

      const { output, directory } = await resident(t, api.url,
        (path) => hostFixture(t, path, requests),
        limit === "turn" ? ["--max-turns", "1"] : ["--seconds", "1"]);

      assert.deepEqual(api.failures, []);
      assert.equal(api.requests.length, 1);
      assert.deepEqual(keyPresses(requests).map((request) => request.down),
        [["a"]]);
      const held = requests.findIndex((request) =>
        request.op === "joystick" && request.buttons?.includes("fire"));
      const release = requests.findIndex((request) =>
        request.op === "keys" && request.release_all);
      assert.ok(held >= 0);
      assert.ok(release > held);
      assert.deepEqual(requests.slice(release, release + 3).map((request) =>
        [request.op, request.port, request.buttons]), [
        ["keys", undefined, undefined],
        ["joystick", 1, []], ["joystick", 2, []],
      ]);
      assert.ok(!/Host failure|Host connection failed|uncertain/i.test(output),
        output);
      assert.ok(!requests.some((request) => request.op === "power_off"));
      const controller = new Controller(join(directory, "host.sock"));
      assert.deepEqual(await controller.status(), { typing: false });
    });
}

const invalidBatches = {
  "non-C64 call in an oversized batch": {
    first: [...Array.from({ length: maxToolCalls }, () => press("a")),
      { name: "not_a_c64_tool", args: {} }],
    followup: undefined,
  },
  "reused IDs after a rejected batch": {
    first: [{ ...press("a"), id: "rejected-call" },
      ...Array.from({ length: maxToolCalls }, () => press("b"))],
    followup: [{ ...press("c"), id: "rejected-call" }],
  },
};
for (const [label, calls] of Object.entries(invalidBatches)) {
  test(`stock Pi stops before mutations for ${label}`, async (t) => {
    const requests: Record<string, any>[] = [];
    const api = await apiFixture((_body, turn) => {
      if (turn === 1) return calls.first;
      assert.equal(turn, 2);
      assert.ok(calls.followup);
      return calls.followup;
    });
    t.after(api.close);

    await resident(t, api.url, (path) => hostFixture(t, path, requests));

    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, calls.followup ? 2 : 1);
    assert.equal(keyPresses(requests).length, 0);
  });
}

test("stock Pi still stops on uncertain input, without replay or follow-up",
  async (t) => {
    const requests: Record<string, any>[] = [];
    const api = await apiFixture(() => [press("a"), press("b")]);
    t.after(api.close);

    await resident(t, api.url,
      (path) => hostFixture(t, path, requests, true));

    assert.deepEqual(api.failures, []);
    assert.equal(api.requests.length, 1);
    assert.deepEqual(keyPresses(requests).map((request) => request.down[0]),
      ["a"]);
  });
