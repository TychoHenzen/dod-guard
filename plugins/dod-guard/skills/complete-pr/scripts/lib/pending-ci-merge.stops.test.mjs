// When the structured merge stops for a check its issue lists as pending exact-head CI (#1402):
// every case stops before the merge and names the check.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeWith } from "./harness/described-merge.mjs";
import { DRAFT_HEAD, draftBody, MERGED_HEAD } from "./harness/described-pull.mjs";
import { CHECK, MERGED_RUN, pendingMerge, recordedAtMergedHead, run, STOPPED } from "./harness/pending-ci-pull.mjs";

const NOT_READ = /pending exact-head CI could not be read: .*HTTP 404/u;
const NO_COMMIT = /ran at an unknown commit/u;

test("E1: a run recorded at the new head that failed, or has not finished, does not pass the check", async () => {
  const cases = [
    [run(MERGED_HEAD, "failure"), `run ${MERGED_RUN} is failure, not success`],
    [run(MERGED_HEAD, null, "in_progress"), `run ${MERGED_RUN} is in_progress, not success`],
    [run(DRAFT_HEAD), `run ${MERGED_RUN} ran at ${DRAFT_HEAD}, not at ${MERGED_HEAD}`],
  ];
  for (const [found, problem] of cases) {
    const { client, completion } = pendingMerge(recordedAtMergedHead(), { runs: { [MERGED_RUN]: found } });

    // biome-ignore lint/performance/noAwaitInLoops: Each case is one whole merge.
    const error = await mergeWith(completion, client).catch((caught) => caught);

    assert.equal(error.code, STOPPED.code, problem);
    assert.ok(error.message.includes(`"${CHECK}": ${problem}`), error.message);
    assert.equal(client.merges(), 0, problem);
  }
});

test("E1: a passing run at the new head of another workflow, or not dispatched, does not pass a dispatch check", async () => {
  const otherWorkflow = ".github/workflows/codeql.yml";
  const cases = [
    [{ ...run(MERGED_HEAD), event: "pull_request" }, `run ${MERGED_RUN} was started by pull_request, not by`],
    [{ ...run(MERGED_HEAD), path: otherWorkflow }, `run ${MERGED_RUN} is a run of ${otherWorkflow}, not of ci.yml`],
  ];
  for (const [found, problem] of cases) {
    const { client, completion } = pendingMerge(recordedAtMergedHead(), { runs: { [MERGED_RUN]: found } });

    // biome-ignore lint/performance/noAwaitInLoops: Each case is one whole merge.
    const error = await mergeWith(completion, client).catch((caught) => caught);

    assert.equal(error.code, STOPPED.code, problem);
    assert.ok(error.message.includes(problem), error.message);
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
  const cases = [
    [new Error("HTTP 404: Not Found"), NOT_READ],
    [{}, NO_COMMIT],
  ];
  for (const [found, message] of cases) {
    const { client, completion } = pendingMerge(recordedAtMergedHead(), { runs: { [MERGED_RUN]: found } });

    // biome-ignore lint/performance/noAwaitInLoops: Each case is one whole merge.
    await assert.rejects(mergeWith(completion, client), { ...STOPPED, message });
    assert.equal(client.merges(), 0);
  }
});
