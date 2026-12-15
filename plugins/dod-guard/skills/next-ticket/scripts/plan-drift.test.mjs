import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import it from "node:test";
import { fileURLToPath } from "node:url";
import { commitAt, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";

const SCRIPT = fileURLToPath(new URL("plan-drift.mjs", import.meta.url));
const P2 = "2026-01-02T00:00:00Z";
const P5 = "2026-01-05T00:00:00Z";
const LOST =
  "step plan task-1 names old/A.test.mjs, which a commit after the plan removed or moved off the default branch";
const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };
const UNKNOWN_REF = /nope/u;
const OVER_THE_REFINEMENT_CAP = 7000;

const remaining = (...lines) => ({ status: 1, json: { outcome: "actionable remainder", remainder: lines } });
const usage = (line) => ({ status: 2, json: { outcome: "usage error", remainder: [line] } });

function plan(id, task, when, text) {
  const body = `## Step plan: ${task}\n\n${text}\n`;
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  return { id, body, created_at: when, user: { login: "me" }, author_association: "NONE" };
}

const STALE = plan(1, "task-1", P2, "File: old/A.test.mjs");

const unplanned = (task) => `step plan ${task} has no accepted comment headed '## Step plan: ${task}'`;

function listing(...ids) {
  const tasks = JSON.stringify(ids.map((id) => ({ id })));
  return `## Implementation notes\n\n### task-list\n\n\`\`\`json\n${tasks}\n\`\`\`\n`;
}

// An empty issue body has no task-list record, so its one task is task-1.
function runDrift(root, comments, { flags = [], body = "" } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "plan-drift-"));
  try {
    const file = path.join(dir, "comments.json");
    const bodyFile = path.join(dir, "body.md");
    writeFileSync(file, JSON.stringify(comments));
    writeFileSync(bodyFile, body);
    const inputs = [`--body-file=${bodyFile}`, `--comments-file=${file}`];
    const argv = [SCRIPT, ...inputs, "--author=me", `--root=${root}`, "--ref=main", ...flags];
    const { status, stdout } = spawnSync(process.execPath, argv, { encoding: "utf8" });
    return { status, json: JSON.parse(stdout) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// One file moves on the third day. Returns the commit that still holds it at the old path.
function moved(root) {
  const first = commitAt(root, "2026-01-01T00:00:00Z", { "old/A.test.mjs": "alpha\n", "keep/B.mjs": "beta\n" });
  commitAt(root, "2026-01-03T00:00:00Z", { "old/A.test.mjs": null, "new/A.test.mjs": "alpha\n" });
  return first;
}

it("stops a plan whose file a later commit moved and starts one whose file is to be created", () =>
  withDatedRepo((root) => {
    moved(root);

    assert.deepEqual(runDrift(root, [STALE]), remaining(LOST));
    assert.deepEqual(runDrift(root, [plan(2, "task-1", P2, "File: new/Fresh.test.mjs")]), VERIFIED);
  }));

it("Keeps: a plan posted with an unquoted path and a note outside parentheses names the same file", () =>
  withDatedRepo((root) => {
    moved(root);
    const noted = (file) => plan(1, "task-1", P2, `File: ${file} section 3\nFile: new/B.mjs and more`);

    assert.deepEqual(runDrift(root, [noted("old/A.test.mjs")]), remaining(LOST));
    assert.deepEqual(runDrift(root, [noted("new/Fresh.test.mjs")]), VERIFIED);
  }));

it("reads the ref, not the working tree", () =>
  withDatedRepo((root) => {
    moved(root);
    // Uncommitted changes that contradict main: the moved file is back, and another file now matches the proxy.
    mkdirSync(path.join(root, "old"), { recursive: true });
    writeFileSync(path.join(root, "old/A.test.mjs"), "alpha\n");
    writeFileSync(path.join(root, "keep/B.mjs"), "alpha\n");
    const searched = plan(1, "task-1", P2, "File: new/A.test.mjs\nProxy check: alpha in .");

    assert.deepEqual(runDrift(root, [STALE]), remaining(LOST));
    assert.deepEqual(runDrift(root, [searched]), VERIFIED);
  }));

it("stops a plan at main that starts at the ref before the move", () =>
  withDatedRepo((root) => {
    const first = moved(root);
    const scoped = plan(1, "task-1", P2, "File: old/A.test.mjs\nProxy check: alpha in old");

    assert.deepEqual(
      runDrift(root, [scoped]),
      remaining(LOST, 'step plan task-1 proxy check "alpha" in old searched no file'),
    );
    assert.deepEqual(runDrift(root, [scoped], { flags: [`--ref=${first}`] }), VERIFIED);
  }));

it("the newest accepted plan decides", () =>
  withDatedRepo((root) => {
    moved(root);
    const replaced = [STALE, plan(2, "task-1", P5, "File: new/A.test.mjs")];
    const current = plan(1, "task-1", P2, "File: new/A.test.mjs");
    const stranger = { ...plan(2, "task-1", P5, "File: old/A.test.mjs"), user: { login: "other" } };

    assert.deepEqual(runDrift(root, replaced), VERIFIED);
    assert.deepEqual(runDrift(root, [current, stranger]), VERIFIED);
  }));

it("checks only the tasks the issue body lists", () =>
  withDatedRepo((root) => {
    moved(root);
    const kept = plan(2, "task-2", P2, "File: keep/B.mjs");

    // A later refinement dropped task-1, whose old plan still names the moved file.
    assert.deepEqual(runDrift(root, [STALE, kept], { body: listing("task-2") }), VERIFIED);
    assert.deepEqual(
      runDrift(root, [STALE, kept], { body: listing("task-2", "task-3") }),
      remaining(unplanned("task-3")),
    );
    assert.deepEqual(runDrift(root, [STALE], { flags: ["--author=nobody"] }), remaining(unplanned("task-1")));
  }));

it("takes no plan from a heading with extra words", () =>
  withDatedRepo((root) => {
    moved(root);
    const worded = plan(2, "task-1 (v2)", P5, "File: keep/B.mjs");
    const replacement = plan(3, "task-1", P5, "File: new/A.test.mjs");

    assert.deepEqual(runDrift(root, [STALE, worded]), remaining(LOST));
    assert.deepEqual(runDrift(root, [STALE, worded, replacement]), VERIFIED);
    assert.deepEqual(runDrift(root, [worded]), remaining(unplanned("task-1")));
  }));

it("reports a proxy that searched no file and a hit no File line names", () =>
  withDatedRepo((root) => {
    moved(root);
    const empty = plan(1, "task-1", P2, "File: new/A.test.mjs\nProxy check: alpha in old");
    const unnamed = plan(1, "task-1", P2, "File: keep/B.mjs\nProxy check: alpha in new");

    assert.deepEqual(
      runDrift(root, [empty]),
      remaining('step plan task-1 proxy check "alpha" in old searched no file'),
    );
    assert.deepEqual(
      runDrift(root, [unnamed]),
      remaining('step plan task-1 proxy check "alpha" in new hits new/A.test.mjs, which no File line names'),
    );
  }));

it("applies none of the refinement format rules", () =>
  withDatedRepo((root) => {
    moved(root);
    const long = plan(1, "task-1", P2, `File: keep/B.mjs\n${"x".repeat(OVER_THE_REFINEMENT_CAP)}`);

    assert.deepEqual(runDrift(root, [long]), VERIFIED);
  }));

it("exits 2 for a bad option, ref, date or task list", () =>
  withDatedRepo((root) => {
    moved(root);
    const undated = plan(1, "task-1", "soon", "File: old/A.test.mjs");
    const unknownRef = runDrift(root, [STALE], { flags: ["--ref=nope"] });

    assert.deepEqual(runDrift(root, [STALE], { flags: ["--ref"] }), usage("--ref=<ref> is required"));
    assert.equal(unknownRef.status, 2);
    assert.match(unknownRef.json.remainder[0], UNKNOWN_REF);
    assert.deepEqual(runDrift(root, [undated]), usage("step plan comment 1 has no valid created_at"));
    assert.deepEqual(runDrift(root, [STALE], { flags: ["--ref=-x"] }), usage("--ref must be a ref name"));
    assert.deepEqual(
      runDrift(root, [STALE], { flags: ["--body-file"] }),
      usage("--body-file=<issue-body.md> is required"),
    );
    assert.deepEqual(
      runDrift(root, [STALE], { body: "## Implementation notes\n\n### task-list\n\nnone\n" }),
      usage("--body-file: task-list record has no JSON block"),
    );
    assert.deepEqual(
      runDrift(root, [STALE], { body: listing(7) }),
      usage("--body-file: task-list record has an entry with no id"),
    );
  }));
