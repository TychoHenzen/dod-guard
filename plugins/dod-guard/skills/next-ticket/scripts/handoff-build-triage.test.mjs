// A rebuild carries the previous handoff's ## Conflict triage record, the only record in the comment of
// an earlier conflict merge.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, HEAD_904 } from "./testing/handoff-proof-harness.mjs";
import { checkpointed, checkpointOf, OLD_HANDOFF, TRIAGE, triaged } from "./testing/triaged-handoff.mjs";

const BOTH_SECTIONS = `\n\n${checkpointOf(checkpointed())}\n${TRIAGE}`;

test("carries the checkpoint and then the conflict triage record, both unchanged", async () => {
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed()));
  assert.equal(code, 0, err);
  assert.ok(out.endsWith(BOTH_SECTIONS), out);
});

test("puts the checkpoint first when the previous handoff held the record above it", async () => {
  const previous = `${triaged(OLD_HANDOFF)}\n${checkpointOf(checkpointed())}`;
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, previous);
  assert.equal(code, 0, err);
  assert.ok(out.endsWith(BOTH_SECTIONS), out);
});

test("carries the record from a handoff with no checkpoint, read back with CRLF line ends", async () => {
  const plain = await build(evidenceFor());
  const previous = triaged(OLD_HANDOFF).replaceAll("\n", "\r\n");
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, previous);
  assert.equal(code, 0, err);
  assert.equal(out, `${plain.out}\n${TRIAGE}`);
});

test("without a conflict triage record the comment gains only the checkpoint", async () => {
  const plain = await build(evidenceFor());
  const { out } = await build(evidenceFor(), BODY_TEXT, checkpointed(HEAD_904));
  assert.equal(out, `${plain.out}\n${checkpointOf(checkpointed(HEAD_904))}`);
});

test("a conflict triage heading inside a fenced example is not a record", async () => {
  const plain = await build(evidenceFor());
  const example = `${OLD_HANDOFF}\n\`\`\`text\n## Conflict triage\n\`\`\`\n`;
  const { out } = await build(evidenceFor(), BODY_TEXT, example);
  assert.equal(out, plain.out);
});
