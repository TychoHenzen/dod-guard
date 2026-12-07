// Conditional GitHub reads for the closure snapshot. Every REST GET goes out with the ETag of the answer
// GitHub last gave for that URL, and GitHub answers 304 Not Modified when the resource still matches
// it. A 304 is not charged to the primary rate limit, and the stored answer it confirms is exactly what
// an unconditional read would have returned at that moment, so the snapshot spends a call only on what
// changed and never reads stale data. Calls of any other shape, such as the GraphQL read and every
// write, go to gh unchanged.
// biome-ignore lint/correctness/noNodejsModules: The runner starts gh through Node's spawnSync.
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: The default store folder sits under the user's home.
import { homedir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: The default store folder is joined from its parts.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: The store folder comes from the environment.
import process from "node:process";
import { acceptedResult, runGh } from "./gh-spawn.mjs";
import { PAGED, readList } from "./snapshot-conditional-list.mjs";
import { readPage } from "./snapshot-conditional-page.mjs";
import { etagStore } from "./snapshot-etag-store.mjs";

export const CACHE_ENV = "DOD_GUARD_GITHUB_CACHE";
const DISABLED = "off";
const PLAIN = ["api"];

const isEndpoint = (arg) => typeof arg === "string" && !arg.startsWith("-") && arg !== "graphql";
const hasShape = (args, prefix) =>
  args.length === prefix.length + 1 && prefix.every((arg, index) => args[index] === arg) && isEndpoint(args.at(-1));

// The reads this runner answers itself: one plain REST GET, or every page of one.
function readOf(args) {
  if (hasShape(args, PLAIN)) {
    return { endpoint: args.at(-1), paged: false };
  }
  if (hasShape(args, PAGED)) {
    return { endpoint: args.at(-1), paged: true };
  }
  return null;
}

function respond(read, context) {
  if (read.paged) {
    return readList(read.endpoint, context);
  }
  const page = readPage(read.endpoint, context);
  return page.ok ? { status: 0, stdout: page.body, stderr: "" } : page.result;
}

// A gh runner in gh-runner's convention that makes the snapshot's reads conditional. `requests` counts
// what GitHub answered: `charged` reads its primary rate limit counted and `notModified` ones it did not.
// Calls it passes through to gh are counted in `passedThrough`.
export function conditionalRunner({ directory, spawn = spawnSync, now = Date.now }) {
  const store = etagStore(directory, { now });
  store.prune();
  const requests = { charged: 0, notModified: 0, passedThrough: 0 };
  const context = { store, spawn, requests };
  const runner = (args, acceptedExitCodes = [0]) => {
    const read = readOf(args);
    if (read === null) {
      requests.passedThrough += 1;
      return runGh(args, acceptedExitCodes, spawn);
    }
    return acceptedResult(respond(read, context), acceptedExitCodes);
  };
  runner.requests = requests;
  return runner;
}

// The store's folder. DOD_GUARD_GITHUB_CACHE names one, or "off" turns conditional reads off. Otherwise it
// sits in the user's local cache folder, outside every checkout and worktree, so every queue run and every
// repository shares it.
export function cacheDirectory(env = process.env) {
  const chosen = env[CACHE_ENV];
  if (chosen === DISABLED) {
    return null;
  }
  if (chosen) {
    return chosen;
  }
  const base = env.LOCALAPPDATA || env.XDG_CACHE_HOME || join(homedir(), ".cache");
  return join(base, "dod-guard", "github-etags");
}

// The runner the snapshot command uses: conditional reads through the shared store, or plain gh when
// DOD_GUARD_GITHUB_CACHE is "off".
export function snapshotRunner(env) {
  const directory = cacheDirectory(env);
  return directory === null ? runGh : conditionalRunner({ directory });
}
