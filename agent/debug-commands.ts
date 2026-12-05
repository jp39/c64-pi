// A fresh read-only preview for the operator, outside the conversation.
import type { ExtensionAPI, ExtensionCommandContext, ToolDefinition }
  from "@earendil-works/pi-coding-agent";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCapabilities, Image, matchesKey, Text, truncateToWidth }
  from "@earendil-works/pi-tui";
import type { Controller } from "./controller.ts";
import { diagnostic, terminalText } from "./diagnostics.ts";
import { screenReaders } from "./tools.ts";

type Preview = Awaited<ReturnType<ToolDefinition["execute"]>>;

function previewText(text: string) {
  // Model results use compact JSON. Indent it for inspection without parsing
  // any tool output as Markdown or printing terminal escapes.
  const formatted = JSON.stringify(JSON.parse(text), null, 2);
  const limit = 65536;
  const display = terminalText(formatted, limit);
  return display + (formatted.length > limit ? "\n[Preview truncated]" : "");
}

async function showPreview(
  ctx: ExtensionCommandContext,
  title: string,
  result: Preview,
) {
  const report = result.content.flatMap((part) =>
    part.type === "text" ? [previewText(part.text)] : []).join("\n");
  const png = result.content.find((part) => part.type === "image");
  // Keep the exact PNG off the transcript, in a private temporary directory.
  let path: string | undefined;
  if (png) {
    const directory = await mkdtemp(join(tmpdir(), "c64-preview-"));
    path = join(directory, "screen.png");
    await writeFile(path, Buffer.from(png.data, "base64"), {
      mode: 0o600, flag: "wx",
    });
  }
  await ctx.ui.custom<void>((tui, theme, keybindings, done) => {
    const body = new Text(report, 0, 0);
    const saved = path && new Text(`PNG saved: ${path}`, 0, 0);
    const image = png && new Image(png.data, png.mimeType,
      { fallbackColor: (value) => theme.fg("muted", value) },
      { filename: "screen.png", maxHeightCells: 8, maxWidthCells: 48 });
    let offset = 0;
    let page = 1;
    return {
      render(width: number) {
        const available = Math.max(1, tui.terminal.rows - 8);
        const filename = saved ? saved.render(width) : [];
        let picture: readonly string[] = [];
        if (image) {
          const info = !getCapabilities().images ?
            "No inline image support detected. Open the saved PNG." :
            available - filename.length < 10 ?
              "Window too short for inline preview. Open the saved PNG." : "";
          picture = info ? [truncateToWidth(theme.fg("muted", info), width)] :
            image.render(width);
        }
        page = Math.max(1, available - picture.length - filename.length);
        const lines = body.render(width);
        offset = Math.min(offset, Math.max(0, lines.length - page));
        const keys = "Up/Down or PgUp/PgDn to scroll; Esc to close";
        return [
          truncateToWidth(theme.fg("accent", title), width),
          ...filename,
          ...picture,
          ...lines.slice(offset, offset + page),
          truncateToWidth(theme.fg("dim", keys), width),
        ];
      },
      invalidate() {
        body.invalidate();
        if (saved) saved.invalidate();
        image?.invalidate();
      },
      handleInput(data: string) {
        if (keybindings.matches(data, "tui.select.cancel")) return done();
        if (matchesKey(data, "up")) offset--;
        else if (matchesKey(data, "down")) offset++;
        else if (matchesKey(data, "pageUp")) offset -= page;
        else if (matchesKey(data, "pageDown")) offset += page;
        else return;
        offset = Math.max(0, offset);
        tui.requestRender();
      },
    };
  });
}

export function registerC64Command(
  pi: Pick<ExtensionAPI, "registerCommand">,
  controller: Controller,
  requireOn?: () => Promise<void>,
) {
  const readers = screenReaders(controller);
  const reads = new Map<string, () => Promise<Preview>>([
    ["observe text", () => readers.observe(true)],
    ["observe image", () => readers.observe(false)],
    ["list_disks", readers.listDisks],
    ["status", readers.status],
  ]);
  const choices = [...reads.keys()];

  pi.registerCommand("c64", {
    description: "Preview the C64 screen, disk list, or host state",
    getArgumentCompletions(prefix) {
      return choices.filter((choice) => choice.startsWith(prefix))
        .map((choice) => ({ value: choice, label: choice }));
    },
    async handler(args, ctx) {
      if (ctx.mode !== "tui") return;
      if (!ctx.isIdle()) {
        ctx.ui.notify("C64 preview needs an idle session. Press Esc to " +
          "stop the task, or let it finish, then rerun /c64.", "warning");
        return;
      }
      const subcommand = args.trim().replace(/\s+/g, " ");
      try {
        let choice: string | undefined = subcommand;
        if (subcommand === "observe") {
          const format = await ctx.ui.select("C64 screen format",
            ["text", "image"]);
          if (!format) return;
          choice = `observe ${format}`;
        } else if (!subcommand) {
          choice = await ctx.ui.select("C64 previews", choices);
        }
        if (!choice) return;
        const read = reads.get(choice);
        if (!read) {
          ctx.ui.notify("Run /c64 to see the available previews.", "warning");
          return;
        }
        await requireOn?.();
        await showPreview(ctx, `C64 preview: /c64 ${choice}`, await read());
      } catch (error) {
        ctx.ui.notify(diagnostic(error), "error");
      }
    },
  });
}
