// Stock Pi owns the UI, sessions, providers, compaction, and agent loop.
import type { ExtensionAPI, ExtensionContext }
  from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { dirname, join, resolve } from "node:path";
import { lstat } from "node:fs/promises";
import { Controller, CommandUncertain } from "./controller.ts";
import { Bookshelf } from "./manuals.ts";
import { createTools, maxToolCalls } from "./tools.ts";
import { registerC64Command } from "./debug-commands.ts";
import { HostPower, HostPowerUncertain } from "./host.ts";
import { loadCharacterPrompt } from "./profile.ts";
import { Skills, skillCatalog } from "./skills.ts";
import { Memory, memoryContext } from "./memory.ts";
import { diagnostic, terminalText } from "./diagnostics.ts";
import { Commentary } from "./commentary.ts";

const empty = () => ({ render: () => [], invalidate() {} });

export default function c64Extension(pi: ExtensionAPI) {
  if (process.env.C64_COMPATIBLE) {
    const config = JSON.parse(process.env.C64_COMPATIBLE);
    pi.registerProvider("c64-compatible", { baseUrl: config.baseUrl,
      apiKey: config.token, api: config.api,
      models: [{ id: config.model, name: config.model, reasoning: false,
        input: ["text", "image"], contextWindow: 128000, maxTokens: 4096,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    });
  }
  const directory = resolve(process.env.C64_PI_PROFILE ?? ".");
  const work = join(directory, "work");
  const store = join(directory, "sessions");
  const controller = new Controller(process.env.C64_HOST_SOCKET ?? "");
  const shelf = new Bookshelf(process.env.C64_MANUAL_DIR ?? "");
  const hostOptions = JSON.parse(process.env.C64_HOST_OPTIONS ?? "{}");
  const power = new HostPower(controller, hostOptions);
  const verbose = process.env.C64_VERBOSE === "1";
  let commentary: Commentary | undefined;
  let character = "";
  let prompt = "";
  let failure: Error | undefined;
  let current: ExtensionContext | undefined;
  const seen = new Set<string>();
  const rejected = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turns = 0;
  const seconds = Number(process.env.C64_SECONDS ?? Infinity);
  const maxTurns = Number(process.env.C64_MAX_TURNS ?? Infinity);
  const stop = (error: Error) => {
    failure ??= error;
    current?.abort();
    const message = error instanceof CommandUncertain ?
      `Command ${error.commandId} uncertain. Inspect before repeating.` :
      diagnostic(error);
    if (current?.hasUI) current.ui.notify(message, "error");
    else console.error(message);
  };
  const skills = new Skills(directory);
  const memory = new Memory(directory);
  const buildPrompt = async () => `${character}\n\n` +
    `${skillCatalog(await skills.list())}\n\n` +
    memoryContext((await memory.read()).text);
  const tools = createTools(controller, shelf, stop, skills, memory, power);
  const names = tools.map((tool) => tool.name);
  registerC64Command(pi, controller, () => power.requireOn());

  for (const tool of tools) pi.registerTool({
    ...tool,
    async execute(id, args, signal, update, ctx) {
      current = ctx;
      if (failure) throw failure;
      return tool.execute(id, args, signal, update, ctx);
    },
    renderShell: "self",
    renderCall(args, _theme, ctx) {
      if (tool.name.startsWith("memory_")) {
        return verbose || ctx.expanded ?
          new Text(`${tool.name} [private content hidden]`, 0, 0) : empty();
      }
      return verbose || ctx.expanded ? new Text(`${tool.name} ` +
        terminalText(JSON.stringify(args)).slice(0, 240), 0, 0) : empty();
    },
    renderResult(result, _options, _theme, ctx) {
      const error = (result.details as any)?.error;
      if (error || ctx.isError) {
        const text = error ?? result.content.find((part) =>
          part.type === "text")?.text ?? "Tool failed";
        // Pi's validation error may echo raw tool arguments. Keep the
        // validation reason, not the argument dump.
        const reason = text.split("\nReceived arguments:")[0].trim();
        return new Text(diagnostic(new Error(reason)), 0, 0);
      }
      if (!verbose && !ctx.expanded) return empty();
      if (tool.name.startsWith("memory_")) {
        return new Text("Memory result [private content hidden]", 0, 0);
      }
      const text = result.content.map((part) => part.type === "text" ?
        terminalText(part.text, 65536) : "[image payload omitted]").join("\n");
      return new Text(text, 0, 0);
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    current = ctx;
    try {
      if (!process.env.C64_PI_PROFILE || !process.env.C64_HOST_SOCKET ||
          !process.env.C64_HOST_OPTIONS ||
          resolve(ctx.cwd) !== work) {
        throw new Error("Use scripts/c64-pi with its isolated profile");
      }
      const file = ctx.sessionManager.getSessionFile();
      // --no-session has no file/dir. Persistent sessions must stay here.
      if (file) {
        if (dirname(resolve(file)) !== store) {
          throw new Error("Session must belong to this resident's store");
        }
        // A fresh Pi file may not exist until the first user message.
        const info = await lstat(file).catch((error) => {
          if (error.code !== "ENOENT") throw error;
          return undefined;
        });
        if (info && !info.isFile()) {
          throw new Error("Session must be a regular file, not a symlink");
        }
      }
      character = await loadCharacterPrompt(
        process.env.C64_SYSTEM_PROMPT ?? "", directory);
      await skills.initialize();
      prompt = await buildPrompt();
      commentary?.close();
      commentary = process.env.C64_COMMENTARY === "1" ?
        new Commentary((caption, signal) =>
        controller.request("commentary", caption, signal), () => {
        const message = "Spectator commentary disconnected; reload Pi to " +
          "reconnect after checking the host build/status.";
        if (ctx.hasUI) ctx.ui.notify(message, "warning");
        else console.error(message);
      }) : undefined;
      seen.clear();
      for (const entry of ctx.sessionManager.getEntries()) {
        if (entry.type !== "message" || entry.message.role !== "assistant") {
          continue;
        }
        for (const part of entry.message.content) {
          if (part.type !== "toolCall") continue;
          if (!names.includes(part.name)) {
            throw new Error("This is not a C64-only conversation");
          }
          seen.add(part.id);
        }
      }
      pi.setActiveTools(names);
      ctx.ui.setToolsExpanded(false);
      ctx.ui.setStatus("c64", "C64 · physical controls only");
    } catch (error) { stop(error as Error); }
  });

  pi.on("before_agent_start", async (_event, ctx) => {
    current = ctx;
    if (failure) { ctx.abort(); return { systemPrompt: prompt }; }
    try {
      prompt = await buildPrompt();
    } catch (error) {
      stop(error as Error);
      return { systemPrompt: prompt };
    }
    pi.setActiveTools(names);
    turns = 0;
    clearTimeout(timer);
    if (Number.isFinite(seconds)) timer = setTimeout(() => {
      ctx.ui.notify("Time budget reached", "warning");
      ctx.abort();
    }, seconds * 1000);
    if (!ctx.model?.input.includes("image")) {
      stop(new Error("Choose an image-capable model for the C64"));
    }
    return { systemPrompt: prompt };
  });

  // Pi appends cwd metadata even to a replacement prompt. Own this final
  // transcript boundary so no coding prompt or host directory reaches it.
  pi.on("context_with_system", (event, ctx) => {
    if (failure) ctx.abort();
    // Do not resend implicit task screenshots from older saved sessions.
    // Keep explicit observations paired with their tool calls.
    const history = event.messages.filter((message) =>
      message.role !== "system" && !("customType" in message &&
        message.customType === "c64-screen"));
    const messages: any[] = [{ role: "system", content: prompt,
      timestamp: Date.now(), toolsAdded: failure ? [] : tools.map((tool) => ({
        name: tool.name, description: tool.description,
        parameters: tool.parameters,
      })) }, ...history];
    return { messages };
  });
  pi.on("message_update", (event) => {
    commentary?.update(event.assistantMessageEvent,
      event.message.role === "assistant" ? event.message.model : "");
  });
  pi.on("message_end", (event) => {
    if (event.message.role !== "assistant") return;
    const calls = event.message.content.filter((part) =>
      part.type === "toolCall");
    rejected.clear();
    const ids = calls.map((call) => call.id);
    // Validate the entire batch before any call can mutate the machine.
    // Non-C64 tools and reused IDs remain fatal, even in a large batch.
    if (new Set(ids).size !== ids.length || calls.some((call) =>
      !names.includes(call.name) || seen.has(call.id))) {
      stop(new Error("Repeated or non-C64 call; agent stopped"));
      return;
    }
    if (calls.length > maxToolCalls) {
      const reason = `Rejected entire batch of ${calls.length} tool calls: ` +
        `limit ${maxToolCalls} per assistant response across all tools. ` +
        "No calls from this batch executed. Submit smaller batches with " +
        "new call IDs; do not assume any input was applied.";
      for (const id of ids) {
        // Consume rejected IDs too. Recovery is a fresh model decision,
        // not permission to replay calls or run a truncated prefix.
        seen.add(id);
        rejected.set(id, reason);
      }
    }
  });
  pi.on("tool_call", (event, ctx) => {
    current = ctx;
    if (failure || !names.includes(event.toolName) ||
        (seen.has(event.toolCallId) && !rejected.has(event.toolCallId))) {
      stop(failure ?? new Error("Repeated or non-C64 call; agent stopped"));
      return { block: true, reason: "Resident stopped", terminate: true };
    }
    const reason = rejected.get(event.toolCallId);
    if (reason) return { block: true, reason };
    seen.add(event.toolCallId);
  });
  pi.on("turn_start", (_event, ctx) => {
    if (++turns > maxTurns) {
      ctx.ui.notify("Turn budget reached", "warning");
      ctx.abort();
    }
  });
  const release = async () => {
    clearTimeout(timer);
    if (!(failure instanceof HostPowerUncertain) &&
        (await power.status()).state === "on") await controller.neutralize();
  };
  pi.on("agent_settled", async () => {
    await release();
    await commentary?.drain();
  });
  pi.on("session_shutdown", async () => {
    try {
      await release();
      await commentary?.drain();
    } finally { commentary?.close(); }
  });
}
