// The structured merge and the checks an issue lists as pending exact-head CI (#1402): the helper
// merges a head only once it reads a passing run of each such check at that head, so a review fix
// that moves the pull request after its draft needs the run again before the merge.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { describedMerge, mergeWith } from "./harness/described-merge.mjs";
import { DRAFT_HEAD, draftBody, ISSUE_BODY, ISSUE_NUMBER, MERGED_HEAD } from "./harness/described-pull.mjs";

const CHECK = "ci.yml full=true dispatch on the branch head";
const ISSUE_WITH_PENDING_CI = `${ISSUE_BODY}\n## Verification\n\n- Pending exact-head CI: ${CHECK}\n`;
const BUILD_TEST_LINE = /^- Pending exact-head CI: build-test.*$/mu;
const DRAFT_RUN = "46094129517";
const MERGED_RUN = "47146300795";
const STOPPED = { code: "pending_ci_not_passed" };
const NOT_READ = /pending exact-head CI could not be read: .*HTTP 404/u;
const NO_COMMIT = /ran at an unknown commit/u;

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

// The merge of the pull request at MERGED_HEAD, over an issue that lists CHECK as pending exact-head CI.
function pendingMerge(description, { issue = ISSUE_WITH_PENDING_CI, runs = RUNS } = {}) {
  return describedMerge(description, { runner: { issues: { [ISSUE_NUMBER]: issue }, runs } });
}

// biome-ignore lint/security/noSecrets: A client method name, not a credential.
const DISPATCH_CALL = "dispatchCiWorkflow";
const dispatches = (client) => client.calls.filter(([call]) => call === DISPATCH_CALL);

test("E1: a review fix that moved the head stops the merge until the pending check passes there", async () => {
  const { client, completion, state } = pendingMerge(described(DRAFT_HEAD, `run ${DRAFT_RUN} passed at ${DRAFT_HEAD}`));

  const error = await mergeWith(completion, client).catch((caught) => caught);

  assert.equal(error.code, STOPPED.code, error.message);
  assert.ok(error.message.includes(`"${CHECK}": no run is recorded as passed at ${MERGED_HEAD}`), error.message);
  assert.ok(error.recovery.includes(`Run each named check at ${MERGED_HEAD}`), error.recovery);
  assert.equal(client.merges(), 0);
  assert.equal(state.writes, 0);
});

test("E1: once the check's run passes at the new head and is recorded, the merge goes ahead", async () => {
  const records = `run ${DRAFT_RUN} passed at ${DRAFT_HEAD}, run ${MERGED_RUN} passed at ${MERGED_HEAD}`;
  const { client, completion, state } = pendingMerge(described(DRAFT_HEAD, records));

  const merged = await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(state.runReads, [MERGED_RUN]);
  assert.ok(merged.includes(`run ${MERGED_RUN} passed at ${MERGED_HEAD}`), merged);
});

test("E1: a run recorded at the new head that failed, or has not finished, does not pass the check", async () => {
  const cases = [
    [run(MERGED_HEAD, "failure"), `run ${MERGED_RUN} is failure, not success`],
    [run(MERGED_HEAD, null, "in_progress"), `run ${MERGED_RUN} is in_progress, not success`],
    [run(DRAFT_HEAD), `run ${MERGED_RUN} ran at ${DRAFT_HEAD}, not at ${MERGED_HEAD}`],
  ];
  for (const [found, problem] of cases) {
    const description = described(MERGED_HEAD, `run ${MERGED_RUN} passed at ${MERGED_HEAD}`);
    const { client, completion } = pendingMerge(description, { runs: { [MERGED_RUN]: found } });

    // biome-ignore lint/performance/noAwaitInLoops: Each case is one whole merge, and the order keeps failures readable.
    const error = await mergeWith(completion, client).catch((caught) => caught);

    assert.equal(error.code, STOPPED.code, problem);
    assert.ok(error.message.includes(`"${CHECK}": ${problem}`), error.message);
    assert.equal(client.merges(), 0, problem);
  }
});

test("a description with no line for the pending check stops the merge and names the check", async () => {
  const { client, completion } = pendingMerge(draftBody(MERGED_HEAD));

  const error = await mergeWith(completion, client).catch((caught) => caught);

  assert.equal(error.code, STOPPED.code);
  assert.ok(error.message.includes(`"${CHECK}": the description has no Pending exact-head CI line for it`));
  assert.equal(client.merges(), 0);
});

test("a run that cannot be read stops the merge, because it is not known to have passed", async () => {
  const description = described(MERGED_HEAD, `run ${MERGED_RUN} passed at ${MERGED_HEAD}`);
  const cases = [
    [new Error("HTTP 404: Not Found"), NOT_READ],
    [{}, NO_COMMIT],
  ];
  for (const [found, message] of cases) {
    const { client, completion } = pendingMerge(description, { runs: { [MERGED_RUN]: found } });

    // biome-ignore lint/performance/noAwaitInLoops: Each case is one whole merge, and the order keeps failures readable.
    await assert.rejects(mergeWith(completion, client), { ...STOPPED, message });
    assert.equal(client.merges(), 0);
  }
});

test("Keeps: a ticket with no pending exact-head CI line merges as before and reads no run", async () => {
  const { client, completion, state } = pendingMerge(draftBody(DRAFT_HEAD), { issue: ISSUE_BODY });

  await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(state.runReads, []);
});

test("Keeps: a head that did not move merges on the run it already has, with no second run", async () => {
  const { client, completion, state } = pendingMerge(
    described(MERGED_HEAD, `run ${MERGED_RUN} passed at ${MERGED_HEAD}`),
  );

  await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(state.runReads, [MERGED_RUN]);
  assert.deepEqual(dispatches(client), []);
});
