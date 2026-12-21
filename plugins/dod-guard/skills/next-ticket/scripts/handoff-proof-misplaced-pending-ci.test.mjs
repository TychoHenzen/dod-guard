import assert from "node:assert/strict";
import test from "node:test";
import { BODY_TEXT, run, withTempFile } from "./testing/handoff-proof-harness.mjs";

const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };
const WHERE = "where the handoff does not read it; move it under Verification";
const misplaced = (line, place) => `pending CI line "${line}" sits ${place}, ${WHERE}`;
const refused = (...remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });
const refine = (body) => withTempFile("body.md", body, (file) => run("refinement", `--body-file=${file}`));

// The body with these lines added at the top of the named section.
const under = (body, heading, ...added) => {
  const parts = body.split(new RegExp(`^## ${heading}$`, "m"));
  if (parts.length !== 2) {
    throw new Error(`the body needs one ## ${heading} heading`);
  }
  return parts.join([`## ${heading}`, "", ...added].join("\n"));
};

test("refinement reports a pending CI line under Implementation notes", async () => {
  const line = "- Pending exact-head CI, outside the matrix: build-test";
  assert.deepEqual(
    await refine(under(BODY_TEXT, "Implementation notes", line)),
    refused(misplaced(line, "under Implementation notes")),
  );
});

test("refinement reports only the line outside Verification when a body has one in each", async () => {
  const line = "- Pending exact-head CI: package-integrity";
  const body = under(BODY_TEXT, "Verification", "Pending exact-head CI: static-analysis");
  assert.deepEqual(
    await refine(under(body, "Acceptance criteria", line)),
    refused(misplaced(line, "under Acceptance criteria")),
  );
});

test("refinement reports a pending CI line written before the first heading", async () => {
  const line = "Pending exact-head CI: build-test";
  assert.deepEqual(await refine(`${line}\n\n${BODY_TEXT}`), refused(misplaced(line, "before the first ## heading")));
});

test("refinement verifies pending CI lines under Verification", async () => {
  const body = under(
    BODY_TEXT,
    "Verification",
    "Pending exact-head CI: static-analysis",
    "- Pending exact-head CI, outside the matrix: build-test",
  );
  assert.deepEqual(await refine(body), VERIFIED);
});

test("refinement ignores a fenced pending CI line in any section", async () => {
  const fenced = ["```text", "- Pending exact-head CI: an example", "```"];
  const sections = ["Outcome", "Implementation notes", "Acceptance criteria", "Verification"];
  const body = sections.reduce((text, heading) => under(text, heading, ...fenced), BODY_TEXT);
  assert.deepEqual(await refine(body), VERIFIED);
});

test("refinement verifies a sentence that names the phrase in its middle", async () => {
  const sentence = "List it as one Pending exact-head CI: <check> line.";
  assert.deepEqual(await refine(under(BODY_TEXT, "Outcome", sentence)), VERIFIED);
});

test("refinement verifies a body with no pending CI line", async () => {
  assert.deepEqual(await refine(BODY_TEXT), VERIFIED);
});
