// Git refuses to clone a submodule from a local path unless protocol.file is
// allowed, so the real-submodule tests allow it for their own process only.
// biome-ignore-all lint/style/noProcessEnv: git reads this setting from the environment, which the helper restores.
// biome-ignore lint/correctness/noNodejsModules: The helper sets git's environment for the test process.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: The helper registers test hooks.
import { after, before } from "node:test";

// Puts one variable back as it was, deleting it when it was unset.
function restoreVariable(name, value) {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}

// Adds protocol.file.allow=always after any GIT_CONFIG_* entries the
// environment already holds, and returns a function that restores them.
export function allowFileSubmodules() {
  const count = Number.parseInt(process.env.GIT_CONFIG_COUNT ?? "0", 10) || 0;
  const names = ["GIT_CONFIG_COUNT", `GIT_CONFIG_KEY_${count}`, `GIT_CONFIG_VALUE_${count}`];
  const saved = names.map((name) => [name, process.env[name]]);
  process.env[`GIT_CONFIG_KEY_${count}`] = "protocol.file.allow";
  process.env[`GIT_CONFIG_VALUE_${count}`] = "always";
  process.env.GIT_CONFIG_COUNT = String(count + 1);
  return () => {
    for (const [name, value] of saved) {
      restoreVariable(name, value);
    }
  };
}

// Allows local submodule clones for every test in the calling file.
export function useFileSubmodules() {
  let restore = () => undefined;
  before(() => {
    restore = allowFileSubmodules();
  });
  after(() => restore());
}
