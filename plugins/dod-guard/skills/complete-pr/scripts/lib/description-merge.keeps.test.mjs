// What the correction leaves alone: a criterion without evidence at the head, a child's closing
// keyword, and every pull request that has no handoff.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { createCompletionRecorder } from "./completion-recorder.mjs";
import { describedMerge, describedRunner, MergingClient, mergeWith } from "./harness/described-merge.mjs";
import { CI_CRITERION, checklist, DRAFT_HEAD, draftBody, matrixRows } from "./harness/described-pull.mjs";

const CHILD = 45;

test("a criterion without a passing row at the merged head is left unchecked", async () => {
  const rows = matrixRows({ [`AC-${CI_CRITERION}`]: { status: "unverified" } });
  const { client, completion } = describedMerge(draftBody(DRAFT_HEAD, { open: [] }), { completion: { rows } });

  const description = await mergeWith(completion, client);

  assert.ok(description.includes(checklist([CI_CRITERION])), description);
});

test("a child's closing keyword does not hide which issue holds the criteria", async () => {
  const { client, completion } = describedMerge(`${draftBody(DRAFT_HEAD)}Closes #${CHILD}\n`, {
    completion: { children: [CHILD] },
  });

  const description = await mergeWith(completion, client);

  assert.ok(description.includes(checklist()), description);
});

test("a pull request without a handoff merges with no description read or write", async () => {
  const { runner, state } = describedRunner({ body: draftBody(DRAFT_HEAD) });
  const request = { children: [], handoffFile: null, ordinary: true, repository: "owner/repo" };
  const ordinary = { ...createCompletionRecorder(request, runner), record: () => ({ records: [] }) };
  const client = new MergingClient(state);

  await mergeWith(ordinary, client);

  assert.equal(ordinary.correctDescription, undefined);
  assert.equal(state.writes, 0);
  assert.equal(client.merges(), 1);
});
