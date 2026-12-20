// Builds the step that records completion evidence once complete-pr has merged, chosen by the
// delivery route the command line names:
// - structured (--handoff-file): one completion record on every linked closing issue and every
//   --children issue, whose pendingRows list the handoff matrix rows that have not passed. The
//   handoff is read when the recorder is built, so an unreadable handoff stops before the merge.
//   This route alone also requires a passing run at the head for each pending exact-head CI check
//   and corrects the pull request description before the merge, from that matrix.
// - ordinary (--ordinary): one ordinary completion record on the one issue the pull request closes,
//   with no pending rows, after the ordinary-path refusals pass. The proof and the merge helper refuse
//   a pull request that closes several issues before the merge, and this recorder stops on any other
//   count, so a merged one never gets a record on each of its issues.
// - no linked issue (--no-linked-issue): no record, so no recorder.
import { readHandoffMatrix } from "../../../../lib/handoff-matrix.mjs";
import { readTextFile } from "../../../../lib/read-text.mjs";
import { recordCompletion } from "./closure-completion.mjs";
import { recordOrdinaryDelivery } from "./closure-legacy.mjs";
import { stop } from "./completion-error.mjs";
import { descriptionApi } from "./description-api.mjs";
import { syncDescription } from "./description-sync.mjs";
import { runGh } from "./gh-runner.mjs";
import { requirePendingCiRuns } from "./pending-ci-gate.mjs";
import { severalIssuesText } from "./several-issues.mjs";

function readHandoffText(path) {
  try {
    return readTextFile(path);
  } catch (error) {
    stop("handoff_unreadable", `Handoff file ${path} could not be read: ${error.message}`);
  }
}

function readMatrix(path) {
  const read = readHandoffMatrix(readHandoffText(path));
  if (read.error) {
    stop("handoff_unreadable", `Handoff file ${path}: ${read.error}`);
  }
  return read;
}

function structuredRecorder(request, runner) {
  const { children, handoffFile, repository } = request;
  const handoff = readMatrix(handoffFile);
  const api = descriptionApi(repository, runner);
  // The merge loop runs the gate first: it reads the run records that the correction would rename
  // "an earlier commit".
  return {
    requirePendingCi: (merge) => requirePendingCiRuns({ api, merge, repository }),
    correctDescription: (merge) => syncDescription({ api, children, handoff, merge, repository }),
    record: (merge) => recordCompletion({ repository, result: merge, matrix: handoff.rows, children, runner }),
  };
}

function ordinaryRecord(repository, merge, runner) {
  const numbers = merge.linkedIssues.map(({ number }) => number);
  if (numbers.length !== 1) {
    let refusal = "closes no issue to record.";
    if (numbers.length > 1) {
      refusal = severalIssuesText(numbers, repository);
    }
    stop(
      "ordinary_issue_count",
      `Pull request #${merge.pullNumber} ${refusal} The ordinary route records exactly one issue.`,
    );
  }
  const [issue] = numbers;
  const { records } = recordOrdinaryDelivery({ repository, pull: merge.pullNumber, issue, runner });
  return { records, ordinary: true };
}

function createCompletionRecorder(request, runner = runGh) {
  if (request.handoffFile !== null) {
    return structuredRecorder(request, runner);
  }
  if (request.ordinary) {
    return { ordinary: true, record: (merge) => ordinaryRecord(request.repository, merge, runner) };
  }
  return null;
}

export { createCompletionRecorder };
