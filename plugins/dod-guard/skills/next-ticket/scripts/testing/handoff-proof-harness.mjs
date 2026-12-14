import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "handoff-proof.mjs");
export const fixture = (name) => path.join(here, "..", "fixtures", name);
export const BODY_904 = path.join(here, "..", "..", "..", "..", "lib", "fixtures", "issue-904-body.md");
export const BODY_TEXT = readFileSync(BODY_904, "utf8");
export const HEAD_904 = "e7e22c4c54840c7983af67f8d631396cf5484999";
const HANDOFF_904 = JSON.parse(readFileSync(fixture("issue-904-handoff.json"), "utf8"));
export const ROWS_904 = HANDOFF_904.acceptanceMatrix;
export const LENSES_904 = HANDOFF_904.reviewLenses;

export const buildHandoff = (rows) =>
  `## Implementation handoff\n\n## Acceptance matrix\n\n\`\`\`json\n${JSON.stringify(rows)}\n\`\`\`\n`;

const CHECKPOINT_CONTEXTS = ["build-test", "quality-guard"];
export const checkpointRows = (head = HEAD_904, state = "present") =>
  CHECKPOINT_CONTEXTS.map((context) => ({
    context,
    provider: "github-actions",
    workflow: "ci.yml",
    runId: 1,
    ref: "codex/904",
    headSha: head,
    state,
  }));
// The saved response of the protection's required_status_checks endpoint, as gh prints it: the same names in
// checks and in the older contexts list. The default protection requires exactly the rows checkpointRows writes.
export const protectionFor = (contexts) => ({
  strict: false,
  contexts,
  // biome-ignore lint/style/useNamingConvention: GitHub's own field name.
  checks: contexts.map((context) => ({ context, app_id: 15_368 })),
});
export const PROTECTION_904 = protectionFor(CHECKPOINT_CONTEXTS);
// The base record lines that step 2 of "Early preflight checkpoint" in submit-draft-pr writes above the rows.
export const BASE_RECORD = [
  "- Base ref: master",
  // biome-ignore lint/security/noSecrets: A commit name made up for a test, not a credential.
  "- Base SHA: 52356702ba5c6c84c8312141feb788550737476d",
  "- Mergeability: MERGEABLE (CLEAN)",
].join("\n");
export const withCheckpoint = (handoff, rows, baseRecord = BASE_RECORD) =>
  `${handoff}\n## Preflight checkpoint\n\n${baseRecord}\n\n\`\`\`json\n${JSON.stringify(rows)}\n\`\`\`\n`;

// Runs the CLI and returns its exit status with the one JSON line it prints.
export function run(...args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  const lines = result.stdout.split("\n").filter(Boolean);
  assert.equal(lines.length, 1, `one JSON line on stdout, got ${result.stdout}`);
  return { status: result.status, json: JSON.parse(lines[0]) };
}

export const withTempFile = (name, content, use) => withFiles([[name, content]], ([file]) => use(file));

// Writes each [name, content] pair into one temporary directory, passes the
// paths to use in the same order, and removes the directory afterwards.
export async function withFiles(files, use) {
  const dir = await mkdtemp(path.join(tmpdir(), "handoff-proof-"));
  try {
    const paths = [];
    for (const [name, content] of files) {
      const file = path.join(dir, name);
      await writeFile(file, content);
      paths.push(file);
    }
    return await use(paths);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const usage = (remainder) => ({ status: 2, json: { outcome: "usage error", remainder } });
export const parseError = (remainder) => ({ status: 2, json: { outcome: "parse error", remainder } });
export const withStaleRow = (rows, id = "R1") =>
  rows.map((row) => (row.id === id ? { ...row, headSha: "deadbeef" } : row));

// Runs a subcommand over a body and a handoff text, both saved to temporary
// files, at the head under test. The defaults are the #904 body and handoff.
// checkpoint undefined means the default (rows at head for finalization only, none
// for refinement and post-push); null means no record; an array is written as given.
// finalization also gets a protection file, PROTECTION_904 unless protection is given.
export const gate = (
  subcommand,
  { body = BODY_TEXT, handoff = buildHandoff(ROWS_904), head = HEAD_904, checkpoint, protection = PROTECTION_904 } = {},
) => {
  const rows = checkpoint === undefined ? (subcommand === "finalization" ? checkpointRows(head) : null) : checkpoint;
  const text = rows === null ? handoff : withCheckpoint(handoff, rows);
  const files = [
    ["body.md", body],
    ["handoff.md", text],
  ];
  if (subcommand === "finalization") {
    files.push(["protection.json", JSON.stringify(protection)]);
  }
  return withFiles(files, ([bodyFile, handoffFile, protectionFile]) => {
    const args = [`--body-file=${bodyFile}`, `--handoff-file=${handoffFile}`, `--head-sha=${head}`];
    return run(subcommand, ...args, ...(protectionFile ? [`--protection-file=${protectionFile}`] : []));
  });
};
