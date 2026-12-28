import { commitMerge } from "./conflict-triage-commit.mjs";
import { applyExactDecisions } from "./conflict-triage-exact.mjs";
import { UsageError } from "./conflict-triage-flags.mjs";
import { checkRegeneration } from "./conflict-triage-generators.mjs";
import {
  outsideRepository,
  readAnswers,
  readJsonIfSet,
  readJudgement,
  readVerification,
  required,
} from "./conflict-triage-inputs.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { pushMerge } from "./conflict-triage-push.mjs";
import { verifyResolution } from "./conflict-triage-resolution.mjs";
import { saveState, startRun } from "./conflict-triage-state.mjs";
import { GitHubClient } from "./github-client.mjs";
import { buildTriageRecord } from "./triage-record.mjs";

const COMMANDS = {
  "apply-exact": (git, flags, { state }) =>
    applyExactDecisions(git, { ...state, ...readJudgement(outsideRepository(git, required(flags, "decisions"))) }),
  abort: (git, _flags, { state }) => ({ merge: abortOwnMerge(git, state.recordedBase) }),
  commit: (git, flags, { state, statePath }) => {
    const mergeSha = commitMerge(git, { ...state, amend: flags.amend === true, message: flags.message ?? "" });
    saveState(statePath, { ...state, mergeSha });
    return { mergeSha };
  },
  push: (git, _flags, { createClient, state }) => {
    const client = createClient(state.repository, state.pullNumber);
    return pushMerge(git, { ...state, readPullRequest: () => client.getPullRequest() });
  },
  record: (_git, flags, { state }) => {
    const record = buildTriageRecord({
      ...state,
      ...readJudgement(flags.decisions),
      answers: readAnswers(flags.answers),
      mergeSha: flags.merge ?? state.mergeSha ?? null,
      stop: readJsonIfSet(flags.stop) ?? state.stop ?? null,
      verification: readVerification(flags.verification),
    });
    return record.text ?? record;
  },
  "regen-check": (git, flags, { state }) =>
    checkRegeneration(git, { expectClean: flags["expect-clean"] === true, generators: state.generators ?? [] }),
  verify: (git, flags, { state }) =>
    verifyResolution(git, { ...state, ...readJudgement(outsideRepository(git, required(flags, "decisions"))) }),
};

function defaultClient(repository, pullNumber) {
  return new GitHubClient(repository, pullNumber);
}

// createClient is the seam a test uses to supply the pull request without
// calling GitHub; the shipped command always uses the gh-backed client.
export async function runCommand(command, flags, { createClient = defaultClient, git }) {
  const statePath = outsideRepository(git, required(flags, "state"));
  if (command === "start") {
    return startRun(git, flags, { createClient, statePath });
  }
  if (!Object.hasOwn(COMMANDS, command)) {
    throw new UsageError(`Unknown command: ${command}`);
  }
  return await COMMANDS[command](git, flags, { createClient, state: readJsonIfSet(statePath), statePath });
}
