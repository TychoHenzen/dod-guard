import assert from "node:assert/strict";
import test from "node:test";
import { row } from "./harness/preflight-checkpoint-rows.mjs";
import { checkpointSection, readPreflightCheckpoint } from "./preflight-checkpoint.mjs";

const section = (rows) =>
  `## Implementation handoff\n\n## Preflight checkpoint\n\n\`\`\`json\n${JSON.stringify(rows)}\n\`\`\`\n`;

test("reads no section as absent", () => {
  assert.deepEqual(readPreflightCheckpoint("## Implementation handoff\n\nNo record here.\n"), { absent: true });
});

test("refuses two sections", () => {
  const result = readPreflightCheckpoint(`${section([row("build-test", "present")])}\n${section([])}`);

  assert.equal(result.error, "handoff has more than one ## Preflight checkpoint section");
});

test("refuses a section with no json block", () => {
  const result = readPreflightCheckpoint("## Preflight checkpoint\n\nNo block.\n");

  assert.equal(result.error, "preflight checkpoint has no JSON block");
});

test("refuses a non-array block", () => {
  const result = readPreflightCheckpoint('## Preflight checkpoint\n\n```json\n{"context": "build-test"}\n```\n');

  assert.equal(result.error, "preflight checkpoint is not a JSON array");
});

test("reads the rows of the json block", () => {
  const rows = [row("build-test", "present"), row("quality-guard", "skipped")];

  assert.deepEqual(readPreflightCheckpoint(section(rows)), { rows });
});

const FENCE = "```";
const SECTION = [
  "## Preflight checkpoint",
  "",
  "Base main at abc1234.",
  "",
  `${FENCE}json`,
  JSON.stringify([row("build-test", "present")]),
  FENCE,
  "",
].join("\n");

test("checkpointSection reports no record as absent", () => {
  assert.deepEqual(checkpointSection("## Implementation handoff\n\nNo record here.\n"), { absent: true });
});

test("checkpointSection returns the heading, prose and block up to the next heading", () => {
  const handoff = `## Implementation handoff\n\nbullets\n\n${SECTION}\n## Later\n\nignored\n`;

  assert.deepEqual(checkpointSection(handoff), { section: SECTION });
});

test("checkpointSection keeps a section that ends the text", () => {
  assert.deepEqual(checkpointSection(`## Implementation handoff\n\n${SECTION}`), { section: SECTION });
});

test("checkpointSection passes on the reader's error", () => {
  assert.equal(
    checkpointSection("## Preflight checkpoint\n\nNo block.\n").error,
    "preflight checkpoint has no JSON block",
  );
  assert.equal(
    checkpointSection(`${SECTION}\n${SECTION}`).error,
    "handoff has more than one ## Preflight checkpoint section",
  );
});
