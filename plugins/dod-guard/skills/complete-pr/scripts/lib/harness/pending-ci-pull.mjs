// A structured pull request whose issue lists one check as pending exact-head CI, for the tests of
// the merge gate on it: the check, its runs at the draft head and at the merged head, and the merge.
import { describedRunner, MergingClient, structuredCompletion } from "./described-merge.mjs";
import { DRAFT_HEAD, draftBody, ISSUE_BODY, ISSUE_NUMBER, MERGED_HEAD } from "./described-pull.mjs";

const CHECK = "ci.yml full=true dispatch on the branch head";
const ISSUE_WITH_PENDING_CI = `${ISSUE_BODY}\n## Verification\n\n- Pending exact-head CI: ${CHECK}\n`;
const BUILD_TEST_LINE = /^- Pending exact-head CI: build-test.*$/mu;
const RUN_PATH = /actions\/runs\/(\d+)$/u;
const DRAFT_RUN = "46094129517";
const MERGED_RUN = "47146300795";
const STOPPED = { code: "pending_ci_not_passed" };

// A workflow run as GitHub's REST API returns it.
const run = (headSha, conclusion = "success", status = "completed") => ({
  conclusion,
  event: "workflow_dispatch",
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  head_sha: headSha,
  path: ".github/workflows/ci.yml",
  status,
});
const RUNS = { [DRAFT_RUN]: run(DRAFT_HEAD), [MERGED_RUN]: run(MERGED_HEAD) };

// The description submit-draft-pr wrote at descriptionHead, whose pending CI line ends with records.
function described(descriptionHead, records) {
  return draftBody(descriptionHead).replace(BUILD_TEST_LINE, `- Pending exact-head CI: ${CHECK}, ${records}.`);
}

// A description that records one run of CHECK as passed at the merged head.
const recordedAtMergedHead = () => described(MERGED_HEAD, `run ${MERGED_RUN} passed at ${MERGED_HEAD}`);

// gh's answer to a run read: the run as GitHub gives it, or a failure with the message of an Error.
function runAnswer(found) {
  if (found instanceof Error) {
    return { status: 1, stdout: "", stderr: found.message };
  }
  return { status: 0, stdout: JSON.stringify(found), stderr: "" };
}

// The merge of the pull request at MERGED_HEAD, over an issue that lists CHECK as pending exact-head
// CI. runReads lists the run ids the merge read, in order; every other read goes to describedRunner.
function pendingMerge(description, { issue = ISSUE_WITH_PENDING_CI, runs = RUNS } = {}) {
  const held = describedRunner({ body: description, issues: { [ISSUE_NUMBER]: issue } });
  const runReads = [];
  const runner = (args) => {
    const runId = RUN_PATH.exec(args.at(-1))?.[1];
    if (runId === undefined) {
      return held.runner(args);
    }
    runReads.push(runId);
    return runAnswer(runs[runId] ?? {});
  };
  const completion = structuredCompletion({ runner });
  return { client: new MergingClient(held.state), completion, runReads, state: held.state };
}

export { CHECK, DRAFT_RUN, described, MERGED_RUN, pendingMerge, recordedAtMergedHead, run, STOPPED };
