import { test } from "node:test";
import assert from "node:assert/strict";
import { hostPaths } from "../paths.ts";

test("host paths use persistent XDG roots, never Pi's work directory", () => {
  assert.deepEqual(hostPaths({}, "/home/operator", "/repo"), {
    state: "/home/operator/.local/state/c64-resident",
    socket: "/home/operator/.local/state/c64-resident/host.sock",
    logs: "/home/operator/.local/state/c64-resident/hosts",
    saves: "/home/operator/.local/state/c64-resident/saves",
    storage: "/home/operator/.local/state/c64-resident/disks",
    system: "/repo/assets/system",
  });
  const overridden = hostPaths({
    XDG_STATE_HOME: "/state",
    XDG_DATA_HOME: "/data", PI_CWD: "/ignored/work",
  }, "/home/operator", "/repo");
  assert.equal(overridden.socket, "/state/c64-resident/host.sock");
  assert.equal(overridden.system, "/repo/assets/system");

  const invalid = hostPaths({ XDG_STATE_HOME: "relative/state",
    XDG_DATA_HOME: "" }, "/home/operator", "/repo");
  assert.deepEqual(invalid, hostPaths({}, "/home/operator", "/repo"));
});
