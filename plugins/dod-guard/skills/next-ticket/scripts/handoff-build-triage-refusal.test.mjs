// A rebuild refuses a ## Conflict triage record it cannot copy whole, and prints no comment, so the
// record is never dropped or cut.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { test } from "node:test";
import { CAPS } from "../../../lib/github-text.mjs";
import { TRIAGE_LIMITS } from "../../../lib/triage-limits.mjs";
import { build, evidenceFor } from "./testing/handoff-build-harness.mjs";
import { BODY_TEXT } from "./testing/handoff-proof-harness.mjs";
import { checkpointed, TRIAGE, triaged } from "./testing/triaged-handoff.mjs";

const BASIS_PREFIX = "- B1: ";
const BASIS_LINE = /^- B1: .*$/mu;
const LONG_LINE = /is 241 characters, over the 240-character limit; write it shorter, do not cut it off/;
const OVER_CAP = /the handoff comment is \d+ characters/;
// Each filler line is under the line limit, so only the number of lines is too large.
const FILLER = `- extra: ${"x".repeat(TRIAGE_LIMITS.line / 2)}\n`;

const withBasisLine = (length) =>
  TRIAGE.replace(BASIS_LINE, `${BASIS_PREFIX}${"x".repeat(length - BASIS_PREFIX.length)}`);

test("refuses a previous handoff with two conflict triage records and builds nothing", async () => {
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(triaged(checkpointed())));
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes("the previous handoff holds 2 ## Conflict triage sections where only one is allowed"), err);
});

test("refuses a carried record line one character over the limit and cuts nothing", async () => {
  const long = withBasisLine(TRIAGE_LIMITS.line + 1);
  const { code, out, err } = await build(evidenceFor(), BODY_TEXT, triaged(checkpointed(), long));
  assert.equal(code, 1);
  assert.equal(out, "");
  assert.ok(err.includes(`the carried ## Conflict triage line "${BASIS_PREFIX}xxx`), err);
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
