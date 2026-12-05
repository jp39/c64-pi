import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnostic } from "../diagnostics.ts";

test("SDK error wording survives without dumping its provider body", () => {
  const body = { error: { message: "The selected model is not supported.",
    type: "invalid_request_error", code: "model_not_found" },
  access_token: "must-not-print", reasoning: "private-content" };
  const sdk = new Error("OpenAI API error (400): 400 " + JSON.stringify(body));

  const text = diagnostic(sdk);
  assert.match(text, /OpenAI API error \(400\)/);
  assert.match(text, /The selected model is not supported/);
  assert.match(text, /model_not_found/);
  assert.ok(!text.includes("must-not-print"));
  assert.ok(!text.includes("private-content"));
  assert.ok(!text.includes("{"));
});

test("login/local SDK errors keep their own wording", () => {
  for (const text of ["Port 1455 is in use, cancel the pending login.",
    "Login cancelled", "Host connection failed", "OAuth state mismatch",
    "Validation failed: text expected <= 4096 characters"]) {
    assert.equal(diagnostic(new Error(text)), text);
  }
  const body = '{"access_token":"must-not-print","error":"invalid_grant"}';
  const text = diagnostic(new Error("Token request failed (400): " + body));
  assert.match(text, /invalid_grant/);
  assert.ok(!text.includes("must-not-print"));
});

test("credential-shaped text and terminal control codes are filtered", () => {
  const text = diagnostic(new Error("Bearer fixture-secret " +
    "sk-fake-key eyJhbGciOi.testpayload.testsignature " +
    'refresh_token="refresh-secret"\x1b[31m'));
  for (const secret of ["fixture-secret", "sk-fake-key", "eyJhbGciOi",
    "refresh-secret", "\x1b"]) assert.ok(!text.includes(secret));
});

test("malformed bodies, HTML and invalid JSON are omitted", () => {
  assert.equal(diagnostic(new SyntaxError("a private JSON fragment")),
    "Invalid JSON configuration/response.");
  assert.ok(!diagnostic(new Error('HTTP 400: {"private": "body"'))
    .includes('"private"'));
  assert.equal(diagnostic(new Error("HTTP 502: <html>private body</html>")),
    "HTTP 502: ");
});
