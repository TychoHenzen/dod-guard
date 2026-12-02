// biome-ignore lint/correctness/noNodejsModules: The command reads and writes its state file.
import { readFileSync, writeFileSync } from "node:fs";
import { startTriage } from "./conflict-triage.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { readGenerators, required } from "./conflict-triage-inputs.mjs";

function readState(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

// A rerun for the same pull request and trusted head keeps the earlier run's
// recorded base, classification and merged submodule pointers, so a stop
// before this run merges never erases what abort, verify and record need from
// the earlier run.
function carriedState(statePath, pullNumber, trustedHead) {
  const previous = readState(statePath);
  if (previous?.pullNumber !== pullNumber || previous?.trustedHead !== trustedHead) {
    return { conflicts: [], gitlinks: {}, recordedBase: null };
  }
  return {
    conflicts: previous.conflicts ?? [],
    gitlinks: previous.gitlinks ?? {},
    recordedBase: previous.recordedBase ?? null,
  };
}

function initialState(run, pullRequest, statePath) {
  const { generators, pullNumber, repository, trustedHead } = run;
  return {
    branch: pullRequest.headBranch,
    ...carriedState(statePath, pullNumber, trustedHead),
    generators,
    pullNumber,
    repository,
    stop: null,
    trustedHead,
  };
}

function recordStop(state, error) {
  state.conflicts = error.details.conflicts ?? state.conflicts;
  state.recordedBase = error.details.recordedBase ?? state.recordedBase;
  state.stop = error.toJSON();
}

export function saveState(path, state) {
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`);
}

export function startRun(git, flags, { createClient, statePath }) {
  const repository = required(flags, "repository");
  const pullNumber = Number.parseInt(required(flags, "pull"), 10);
  const trustedHead = required(flags, "trusted-head");
  const generators = readGenerators(git, flags);
  const client = createClient(repository, pullNumber);
  const pullRequest = client.getPullRequest();
  const run = { generators, pullNumber, repository, trustedHead };
  const input = { ...run, defaultBranch: client.getRepository().defaultBranch, pullRequest };
  const state = initialState(run, pullRequest, statePath);
  const beforeMerge = ({ recordedBase }) => {
    state.conflicts = [];
    state.gitlinks = {};
    state.recordedBase = recordedBase;
    saveState(statePath, state);
  };
  try {
    const result = startTriage(git, input, { beforeMerge });
    state.conflicts = result.conflicts;
    state.gitlinks = result.gitlinks;
    saveState(statePath, state);
    return result;
  } catch (error) {
    if (error instanceof TriageStop) {
      recordStop(state, error);
      saveState(statePath, state);
    }
    throw error;
  }
}
