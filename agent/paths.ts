// Operator-owned host storage is independent of Pi's cwd and sessions.
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

export function hostPaths(env: NodeJS.ProcessEnv = process.env,
  home = homedir()) {
  const base = (name: string, fallback: string) => {
    const value = env[name];
    return value && isAbsolute(value) ? value : join(home, fallback);
  };
  const state = join(base("XDG_STATE_HOME", ".local/state"), "c64-resident");
  const data = join(base("XDG_DATA_HOME", ".local/share"), "c64-resident");
  return { state, data, socket: join(state, "host.sock"),
    logs: join(state, "hosts"), saves: join(state, "saves"),
    system: join(data, "system") };
}
