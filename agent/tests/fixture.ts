// Scripted local inference: exercises Pi's real adapter without an account.
import { createServer } from "node:http";
import { once } from "node:events";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";

export interface Call { name: string; args: Record<string, unknown> }
type FixtureReply = Call[] | { status: number; body: unknown };
export async function apiFixture(
  respond: (body: any, turn: number) => FixtureReply | Promise<FixtureReply>,
) {
  const requests: any[] = [];
  const failures: unknown[] = [];
  const server = createServer(async (req, res) => {
    try {
      let text = "";
      for await (const chunk of req) {
        text += chunk;
        if (text.length > 16 * 1024 ** 2) throw new Error("Request too large");
      }
      if (req.url !== "/v1/chat/completions") throw new Error("Wrong route");
      if (req.headers.authorization !== "Bearer fixture-secret") {
        throw new Error("Wrong fixture credential");
      }
      const body = JSON.parse(text);
      requests.push(body);
      const calls = await respond(body, requests.length);
      if (!Array.isArray(calls)) {
        res.writeHead(calls.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(calls.body));
        return;
      }
      const delta = calls.length ? { role: "assistant", tool_calls: calls.map(
        (call, index) => ({ index, id: `fixture-${requests.length}-${index}`,
          type: "function", function: { name: call.name,
            arguments: JSON.stringify(call.args) } }),
      ) } : { role: "assistant", content: "Good night." };
      const chunk = (value: any, finish_reason: string | null) => ({
        id: `chatcmpl-fixture-${requests.length}`, model: "fixture",
        object: "chat.completion.chunk", created: 1,
        choices: [{ index: 0, delta: value, finish_reason }],
      });
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: " + JSON.stringify(chunk(delta, null)) + "\n\n");
      res.write("data: " + JSON.stringify(chunk({}, calls.length ?
        "tool_calls" : "stop")) + "\n\n");
      res.end("data: [DONE]\n\n");
    } catch (error) {
      failures.push(error);
      res.writeHead(500).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  return { requests, failures, url: `http://127.0.0.1:${port}/v1`,
    close: () => new Promise<void>((done) => server.close(() => done())) };
}

export async function fixtureModel(runtime: ModelRuntime, url: string) {
  runtime.registerProvider("fixture", {
    api: "openai-completions", baseUrl: url,
    models: [{ id: "fixture", name: "Fixture", reasoning: false,
      input: ["text", "image"], contextWindow: 128000, maxTokens: 1024,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  });
  await runtime.setRuntimeApiKey("fixture", "fixture-secret");
}

export const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8" +
  "/x8AAwMCAO+a0AAAAABJRU5ErkJggg==", "base64",
);
