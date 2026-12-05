// Pi 1.7 has no hook for the interactive quit hint. Adapt only that call
// site in the resident child, leaving the SDK and installed files alone.
import { registerHooks } from "node:module";

const target = new URL("../node_modules/@earendil-works/pi-coding-agent/" +
  "dist/modes/interactive/interactive-mode.js", import.meta.url).href;
const original = "const resumeCommand = " +
  "formatResumeCommand(this.sessionManager);\n        if (resumeCommand) {";
const replacement = `const resumeCommand =
            formatResumeCommand(this.sessionManager) &&
            process.env.C64_RESUME_COMMAND + " --session " +
            quoteIfNeeded(this.sessionManager.getSessionId());
        if (resumeCommand) {`;

registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (url !== target) return result;

    const source = result.source.toString();
    const parts = source.split(original);
    if (parts.length !== 2) {
      throw new Error("Update the C64 quit hint adapter for this Pi version");
    }
    return { ...result, source: parts.join(replacement) };
  },
});
