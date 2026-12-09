// What the merged pull request's description shows on the structured route. Each test runs the whole
// merge loop with the recorder the helper builds from --handoff-file.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { describedRunner, MergingClient, mergeWith, structuredCompletion } from "./harness/described-merge.mjs";
import {
  BASE_SHA,
  CI_CRITERION,
  checklist,
  DRAFT_HEAD,
  draftBody,
  HANDOFF_URL,
  MERGED_HEAD,
  PULL_NUMBER,
  SHORT_LENGTH,
} from "./harness/described-pull.mjs";

const CHECKS_LINE = `- Checks at ${MERGED_HEAD}: required checks passed (build-test)`;

async function merged(body) {
  const { runner, state } = describedRunner({ body });
  const client = new MergingClient(state);
  const description = await mergeWith(structuredCompletion({ runner }), client);
  return { client, description, state };
}

test("E1: the merged description names the merged head, not the draft's, wherever it named its checks", async () => {
  const { description } = await merged(draftBody(DRAFT_HEAD));

  assert.equal(description.includes(DRAFT_HEAD.slice(0, SHORT_LENGTH)), false, description);
  assert.ok(description.includes(`- Handoff: ${HANDOFF_URL} (head ${MERGED_HEAD})`), description);
  assert.ok(description.includes(`- Preflight checkpoint: same handoff record (head ${MERGED_HEAD})`), description);
  assert.ok(description.includes(CHECKS_LINE), description);
  assert.ok(description.includes("## Verification (an earlier commit)"), description);
  assert.ok(description.includes("run 48041323511 passed at an earlier commit."), description);
  assert.ok(description.includes(`Control on the base ${BASE_SHA}`), description);
  assert.ok(description.endsWith("- Remainder: none\n\nCloses #44\n"), description);
});

test("E2: a criterion the handoff passes at the merged head merges checked, with every other one", async () => {
  const { description } = await merged(draftBody(MERGED_HEAD, { open: [CI_CRITERION] }));

  assert.ok(description.includes(checklist()), description);
  assert.ok(description.includes(CHECKS_LINE), description);
  assert.ok(description.includes(`Checks at ${MERGED_HEAD.slice(0, SHORT_LENGTH)}\n`), description);
});

test("a description that already agrees with the handoff is not written", async () => {
  const { client, state } = await merged(draftBody(MERGED_HEAD, { open: [] }).replaceAll("\n", "\r\n"));

  assert.equal(state.writes, 0);
  assert.equal(client.merges(), 1);
});

test("a corrected description is written once and not again on a rerun", async () => {
  const first = await merged(draftBody(DRAFT_HEAD));
  const rerun = await merged(first.description);

  assert.equal(first.state.writes, 1);
  assert.equal(rerun.state.writes, 0);
});

test("the correction touches the description only, never the issue or the handoff", async () => {
  const { runner, state } = describedRunner({ body: draftBody(DRAFT_HEAD) });
  const seen = [];
  const watching = (args) => {
    seen.push(args.filter((arg) => arg.startsWith("repos/") || arg === "PATCH"));
    return runner(args);
  };

  await mergeWith(structuredCompletion({ runner: watching }), new MergingClient(state));

  const writes = seen.filter((call) => call.includes("PATCH"));
  assert.deepEqual(writes, [["PATCH", `repos/owner/repo/pulls/${PULL_NUMBER}`]]);
});
