import { test } from "node:test";
import assert from "node:assert/strict";
import { hostPaths } from "../paths.ts";

test("host paths use persistent XDG roots, never Pi's work directory", () => {
  assert.deepEqual(hostPaths({}, "/home/operator"), {
    state: "/home/operator/.local/state/c64-resident",
    data: "/home/operator/.local/share/c64-resident",
    socket: "/home/operator/.local/state/c64-resident/host.sock",
    logs: "/home/operator/.local/state/c64-resident/hosts",
    saves: "/home/operator/.local/state/c64-resident/saves",
    system: "/home/operator/.local/share/c64-resident/system",
  });
  const overridden = hostPaths({ XDG_STATE_HOME: "/state",
    XDG_DATA_HOME: "/data", PI_CWD: "/ignored/work" }, "/home/operator");
  assert.equal(overridden.socket, "/state/c64-resident/host.sock");
  assert.equal(overridden.system, "/data/c64-resident/system");

  const invalid = hostPaths({ XDG_STATE_HOME: "relative/state",
    XDG_DATA_HOME: "" }, "/home/operator");
  assert.deepEqual(invalid, hostPaths({}, "/home/operator"));
});
