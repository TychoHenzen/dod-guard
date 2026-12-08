// A rebuild carries the previous handoff's ## Conflict triage record, the only record of an earlier
// conflict merge, and refuses one it cannot copy whole.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { CAPS } from "../../../lib/github-text.mjs";
import { TRIAGE_LIMITS } from "../../../lib/triage-limits.mjs";
import { buildTriageRecord } from "../../complete-pr/scripts/lib/triage-record.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT, checkpointRows, HEAD_904, withCheckpoint } from "./testing/handoff-proof-harness.mjs";

const SHA_LENGTH = 40;
const OLD_HEAD = "a".repeat(SHA_LENGTH);
const BASE = "b".repeat(SHA_LENGTH);
const MERGE = "d".repeat(SHA_LENGTH);
const OLD_HANDOFF = "## Implementation handoff\n\n- old bullet\n";
const BASIS_PREFIX = "- B1: ";
const HEADING = "## Conflict triage";
const BASIS_LINE = /^- B1: .*$/mu;
const LONG_LINE = /is 241 characters, over the 240-character limit; write it shorter, do not cut it off/;
const OVER_CAP = /the handoff comment is \d+ characters/;
// Each filler line is under the line limit, so only the number of lines is too large.
const FILLER = `- extra: ${"x".repeat(TRIAGE_LIMITS.line / 2)}\n`;

// The record exactly as complete-pr renders it, with its base, merge, one line per path and results.
const TRIAGE = buildTriageRecord({
  bases: [{ id: "B1", text: "AC-1 keeps both values" }],
  conflicts: [{ class: "source", code: "UU", path: "src/value.txt" }],
  decisions: [{ basis: "B1", decision: "combine", path: "src/value.txt", questionIds: [] }],
  mergeSha: MERGE,
  recordedBase: BASE,
  trustedHead: OLD_HEAD,
  verification: [{ name: "npm test", result: "pass" }],
}).text;

const checkpointed = (head = OLD_HEAD) => withCheckpoint(OLD_HANDOFF, checkpointRows(head));
const checkpointOf = (handoff) => handoff.slice(handoff.indexOf("## Preflight checkpoint"));
// complete-pr appends the record after a blank line.
const triaged = (handoff, triage = TRIAGE) => `${handoff}\n${triage}`;
const withBasisLine = (length) =>
  TRIAGE.replace(BASIS_LINE, `${BASIS_PREFIX}${"x".repeat(length - BASIS_PREFIX.length)}`);

test("carries the checkpoint and then the conflict triage record, both unchanged", async () => {
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed()));
  assert.equal(code, 0, err);
  assert.ok(out.endsWith(`\n\n${checkpointOf(checkpointed())}\n${TRIAGE}`), out);
});

test("puts the checkpoint first when the previous handoff held the record above it", async () => {
  const previous = `${triaged(OLD_HANDOFF)}\n${checkpointOf(checkpointed())}`;
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, previous);
  assert.equal(code, 0, err);
  assert.ok(out.endsWith(`\n\n${checkpointOf(checkpointed())}\n${TRIAGE}`), out);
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
  const example = `${OLD_HANDOFF}\n\`\`\`text\n${HEADING}\n\`\`\`\n`;
  const { out } = await build(evidenceFor(), BODY_TEXT, example);
  assert.equal(out, plain.out);
});

test("refuses a previous handoff with two conflict triage records and builds nothing", async () => {
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(triaged(checkpointed())));
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes(`the previous handoff holds 2 ${HEADING} sections where only one is allowed`), err);
});

test("refuses a carried record line one character over the limit and cuts nothing", async () => {
  const long = withBasisLine(TRIAGE_LIMITS.line + 1);
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed(), long));
  assert.equal(code, 1);
  assert.equal(out, "");
  const name = `the carried ${HEADING} line "${BASIS_PREFIX}xxx`;
  assert.ok(err.includes(name), err);
  assert.match(err, LONG_LINE);
});

test("carries a record line exactly at the limit", async () => {
  const full = withBasisLine(TRIAGE_LIMITS.line);
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed(), full));
  assert.equal(code, 0, err);
  assert.ok(out.endsWith(full), out);
});

// The record has no limit of its own as a whole, so only the comment's cap stops an oversized one.
test("refuses a carried record that puts the whole comment over its cap", async () => {
  const padded = `${TRIAGE}${FILLER.repeat(Math.ceil(CAPS.handoff / FILLER.length))}`;
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed(), padded));
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.match(err, OVER_CAP);
});
