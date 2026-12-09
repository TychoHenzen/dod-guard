// When the merge stops because the description cannot be corrected, and that it stops before the
// merge in every case.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { describedMerge, mergeWith } from "./harness/described-merge.mjs";
import { checklist, convergence, DRAFT_HEAD, draftBody, SHORT_LENGTH } from "./harness/described-pull.mjs";

const STOPPED = { code: "description_not_corrected" };
const REFUSED = /could not be corrected: HTTP 403/;
const DIFFERS = /read back differs/;
const CAP = /4000-character cap/;
const STALE_MATRIX = new RegExp(`handoff matrix is for ${DRAFT_HEAD.slice(0, SHORT_LENGTH)}`);
const KEPT_LENGTH = 100;
const CAP_LENGTH = 4000;

test("E3: a refused description edit stops before the merge", async () => {
  const refuse = () => {
    throw new Error("HTTP 403: Resource not accessible by integration");
  };
  const { client, completion } = describedMerge(draftBody(DRAFT_HEAD), { runner: { write: refuse } });

  await assert.rejects(mergeWith(completion, client), { ...STOPPED, message: REFUSED });
  assert.equal(client.merges(), 0);
});

test("E3: a description that reads back differently stops before the merge", async () => {
  const truncate = (text, store) => store(text.slice(0, KEPT_LENGTH));
  const { client, completion } = describedMerge(draftBody(DRAFT_HEAD), { runner: { write: truncate } });

  await assert.rejects(mergeWith(completion, client), { ...STOPPED, message: DIFFERS });
  assert.equal(client.merges(), 0);
});

test("a correction over the pull request body cap stops before any write", async () => {
  const { client, completion, state } = describedMerge(`${draftBody(DRAFT_HEAD)}${"x".repeat(CAP_LENGTH)}`);

  await assert.rejects(mergeWith(completion, client), { ...STOPPED, message: CAP });
  assert.equal(state.writes, 0);
  assert.equal(client.merges(), 0);
});

test("a handoff matrix bound to another head corrects nothing and stops before the merge", async () => {
  const { client, completion, state } = describedMerge(draftBody(DRAFT_HEAD), { completion: { head: DRAFT_HEAD } });

  await assert.rejects(mergeWith(completion, client), { ...STOPPED, message: STALE_MATRIX });
  assert.equal(state.writes, 0);
  assert.equal(client.merges(), 0);
});

test("a description that closes no issue with proven criteria stops before the merge", async () => {
  const { client, completion } = describedMerge(`${checklist()}\n\n${convergence(DRAFT_HEAD)}\n`);

  await assert.rejects(mergeWith(completion, client), STOPPED);
  assert.equal(client.merges(), 0);
});
