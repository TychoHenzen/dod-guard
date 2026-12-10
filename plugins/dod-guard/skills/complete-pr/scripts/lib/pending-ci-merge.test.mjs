// The structured merge and the checks an issue lists as pending exact-head CI (#1402): the helper
// merges a head only once it reads a passing run of each such check at that head, so a review fix
// that moves the pull request after its draft needs the run again before the merge.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeWith } from "./harness/described-merge.mjs";
import { DRAFT_HEAD, draftBody, ISSUE_BODY, MERGED_HEAD } from "./harness/described-pull.mjs";
import {
  CHECK,
  DRAFT_RUN,
  described,
  MERGED_RUN,
  pendingMerge,
  recordedAtMergedHead,
  STOPPED,
} from "./harness/pending-ci-pull.mjs";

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
  const { client, completion, runReads } = pendingMerge(described(DRAFT_HEAD, records));

  const merged = await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(runReads, [MERGED_RUN]);
  assert.ok(merged.includes(`run ${MERGED_RUN} passed at ${MERGED_HEAD}`), merged);
});

test("Keeps: a ticket with no pending exact-head CI line merges as before and reads no run", async () => {
  const { client, completion, runReads } = pendingMerge(draftBody(DRAFT_HEAD), { issue: ISSUE_BODY });

  await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(runReads, []);
});

test("Keeps: a head that did not move merges on the run it already has, with no second run", async () => {
  const { client, completion, runReads } = pendingMerge(recordedAtMergedHead());

  await mergeWith(completion, client);

  assert.equal(client.merges(), 1);
  assert.deepEqual(runReads, [MERGED_RUN]);
  assert.deepEqual(dispatches(client), []);
});
