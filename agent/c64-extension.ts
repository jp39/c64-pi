// Stock Pi owns the UI, sessions, providers, compaction, and agent loop.
import type { ExtensionAPI, ExtensionContext }
  from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { dirname, join, resolve } from "node:path";
import { lstat } from "node:fs/promises";
import { Controller, CommandUncertain } from "./controller.ts";
import { Bookshelf } from "./manuals.ts";
import { createTools } from "./tools.ts";
import { loadPrompt } from "./profile.ts";
import { diagnostic, terminalText } from "./diagnostics.ts";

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
  const verbose = process.env.C64_VERBOSE === "1";
  let prompt = "";
  let failure: Error | undefined;
  let current: ExtensionContext | undefined;
  const seen = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turns = 0;
  const seconds = Number(process.env.C64_SECONDS ?? Infinity);
  const maxTurns = Number(process.env.C64_MAX_TURNS ?? Infinity);
  const stop = (error: Error) => {
    failure ??= error;
    current?.abort();
    current?.ui.notify(error instanceof CommandUncertain ?
      `Command ${error.commandId} uncertain. Inspect before repeating.` :
      diagnostic(error), "error");
  };
  const tools = createTools(controller, shelf, stop);
  const names = tools.map((tool) => tool.name);

  for (const tool of tools) pi.registerTool({
    ...tool,
    async execute(id, args, signal, update, ctx) {
      current = ctx;
      if (failure) throw failure;
      return tool.execute(id, args, signal, update, ctx);
    },
    renderShell: "self",
    renderCall(args, _theme, ctx) {
      return verbose || ctx.expanded ? new Text(`${tool.name} ` +
        terminalText(JSON.stringify(args)).slice(0, 240), 0, 0) : empty();
    },
    renderResult(result, _options, _theme, ctx) {
      const error = (result.details as any)?.error;
      if (error || ctx.isError) {
        const text = error ?? result.content.find((part) =>
          part.type === "text")?.text ?? "Tool failed";
        return new Text(diagnostic(new Error(text)), 0, 0);
      }
      if (!verbose && !ctx.expanded) return empty();
      const text = result.content.map((part) => part.type === "text" ?
        terminalText(part.text, 65536) : "[image payload omitted]").join("\n");
      return new Text(text, 0, 0);
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    current = ctx;
    try {
      if (!process.env.C64_PI_PROFILE || !process.env.C64_HOST_SOCKET ||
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
      prompt = await loadPrompt(process.env.C64_SYSTEM_PROMPT ?? "");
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
    pi.setActiveTools(names);
    turns = 0;
    clearTimeout(timer);
    if (Number.isFinite(seconds)) timer = setTimeout(() => {
      ctx.ui.notify("Time budget reached", "warning");
      ctx.abort();
    }, seconds * 1000);
    try {
      if (!ctx.model?.input.includes("image")) {
        throw new Error("Choose an image-capable model for the C64");
      }
      const capture = await controller.observe(ctx.signal);
      const content: any[] = [{ type: "text",
        text: "Current television capture:\n" +
          JSON.stringify(capture.metadata) }, { type: "image",
        mimeType: "image/png", data: capture.image.toString("base64") }];
      return { systemPrompt: prompt,
        message: { customType: "c64-screen", display: false, content } };
    } catch (error) {
      if (!ctx.signal?.aborted) stop(error as Error);
      return { systemPrompt: prompt };
    }
  });

  // Pi appends cwd metadata even to a replacement prompt. Own this final
  // transcript boundary so no coding prompt or host directory reaches it.
  pi.on("context_with_system", (event, ctx) => {
    if (failure) ctx.abort();
    // Only the latest view matters; dropping older task screenshots avoids
    // carrying an ever-growing stack of stale C64 images in model context.
    const isScreen = (message: any) => {
      if (!("content" in message) || !Array.isArray(message.content)) {
        return false;
      }
      const first = message.content[0];
      return first?.type === "text" &&
        first.text.startsWith("Current television capture:");
    };
    // Keep the newest task-start view at its chronological position. A
    // later observe tool result remains newer and is not shadowed by it.
    let latest = -1;
    event.messages.forEach((message, index) => {
      if (isScreen(message)) latest = index;
    });
    const history = event.messages.filter((message, index) =>
      message.role !== "system" && (!isScreen(message) || index === latest));
    const messages: any[] = [{ role: "system", content: prompt,
      timestamp: Date.now(), toolsAdded: failure ? [] : tools.map((tool) => ({
        name: tool.name, description: tool.description,
        parameters: tool.parameters,
      })) }, ...history];
    return { messages };
  });
  pi.on("message_end", (event) => {
    if (event.message.role !== "assistant") return;
    const calls = event.message.content.filter((part) =>
      part.type === "toolCall");
    if (calls.length > 8 || calls.some((call) => !names.includes(call.name))) {
      stop(new Error("Invalid C64 tool-call batch; agent stopped"));
    }
  });
  pi.on("tool_call", (event, ctx) => {
    current = ctx;
    if (failure || !names.includes(event.toolName) ||
        seen.has(event.toolCallId)) {
      stop(failure ?? new Error("Repeated or non-C64 call; agent stopped"));
      return { block: true, reason: "Resident stopped", terminate: true };
    }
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
    await controller.neutralize();
  };
  pi.on("agent_settled", release);
  pi.on("session_shutdown", release);
}
