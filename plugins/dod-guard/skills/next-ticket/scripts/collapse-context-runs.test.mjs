import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { HANDOFF_LIMITS } from "../../../lib/handoff-limits.mjs";
import { checkpointRemainder, checkpointSection } from "../../../lib/preflight-checkpoint.mjs";
import { runCli } from "./collapse-context-runs.mjs";
import { buildHandoff, gate, HEAD_904, ROWS_904 } from "./testing/handoff-proof-harness.mjs";

const HEAD = "abc1234";
const base = { provider: "github-actions", workflow: "codeql.yml", ref: "codex/1165", headSha: HEAD, state: "present" };
const run = (event, runId) => ({ context: "Analyze C#", event, runId, ...base });
const row = (runId) => ({ context: "Analyze C#", runId, ...base });
const USAGE = "usage: node collapse-context-runs.mjs --runs-file=<runs.json>";

function sink() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join("") };
}

function execute(t, content, argv = null) {
  const dir = mkdtempSync(path.join(tmpdir(), "collapse-context-runs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "runs.json");
  writeFileSync(file, content);
  const stdout = sink();
  const stderr = sink();
  const code = runCli(argv ?? [`--runs-file=${file}`], { stdout, stderr });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

test("writes the one pull_request row, and the checkpoint reader accepts it at the head", (t) => {
  const result = execute(t, JSON.stringify([run("push", 11), run("pull_request", 12)]));
  const rows = JSON.parse(result.stdout);

  assert.equal(result.code, 0);
  assert.deepEqual(rows, [row(12)]);
  assert.deepEqual(checkpointRemainder(rows, HEAD), []);
});

test("exits 1 with an empty stdout when one event ran twice", (t) => {
  const result = execute(t, JSON.stringify([run("pull_request", 11), run("pull_request", 12)]));

  assert.equal(result.code, 1);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "required context Analyze C# has more than one pull_request run\n");
});

test("exits 1 for several events with no pull_request run, and 0 for a lone push run", (t) => {
  const stopped = execute(t, JSON.stringify([run("push", 11), run("workflow_dispatch", 12)]));
  const lone = execute(t, JSON.stringify([run("push", 11)]));

  assert.deepEqual([stopped.code, stopped.stdout, lone.code], [1, "", 0]);
  assert.match(stopped.stderr, /^required context Analyze C# has push and workflow_dispatch runs but no pull_request/);
  assert.deepEqual(JSON.parse(lone.stdout), [row(11)]);
});

test("exits 1 for a run that names its context with name instead of context", (t) => {
  const renamed = { name: "Analyze C#", event: "pull_request", runId: 11, ...base };
  const result = execute(t, JSON.stringify([renamed]));

  assert.deepEqual([result.code, result.stderr], [1, "run 1 is malformed\n"]);
});

test("the reader still names a checkpoint that holds both rows of one context", () => {
  const remainder = checkpointRemainder([row(11), row(12)], HEAD);

  assert.deepEqual(remainder, ["required context Analyze C# appears more than once"]);
});

test("exits 2 with the usage line for a missing option, an extra option, and a bare word", (t) => {
  for (const argv of [[], ["--runs-file=x.json", "--extra=1"], ["runs.json"]]) {
    const result = execute(t, "[]", argv);

    assert.equal(result.code, 2);
    assert.match(result.stderr, /--runs-file=<runs\.json> is the only option and is required/);
    assert.ok(result.stderr.endsWith(`${USAGE}\n`));
  }
});

test("exits 2 for an unreadable file, invalid JSON, and a JSON value that is not an array", (t) => {
  const missing = execute(t, "[]", ["--runs-file=no-such-runs.json"]);
  const invalid = execute(t, "{not json");
  const object = execute(t, "{}");

  assert.match(missing.stderr, /^cannot read --runs-file no-such-runs\.json\n/);
  assert.match(invalid.stderr, /^--runs-file is not valid JSON\n/);
  assert.match(object.stderr, /^--runs-file must hold a JSON array\n/);
  assert.deepEqual([missing.code, invalid.code, object.code], [2, 2, 2]);
});

test("a rerun over the corrected runs file prints the row", (t) => {
  const stopped = execute(t, JSON.stringify([run("pull_request", 11), run("pull_request", 12)]));
  const rerun = execute(t, JSON.stringify([run("pull_request", 12)]));

  assert.equal(stopped.code, 1);
  assert.equal(rerun.code, 0);
  assert.deepEqual(JSON.parse(rerun.stdout), [row(12)]);
});

// The ten checks that write-off's main branch requires, the case that went over the limit.
const REQUIRED_CHECKS = [
  "Analyze (csharp)",
  "Analyze (javascript-typescript)",
  "Asset Manager sync fixture",
  "Build (.NET analyzers)",
  "Format check (.NET)",
  "GitHub Actions lint",
  "NuGet vulnerability check",
  "quality-guard",
  "Unit tests (.NET)",
  "Godot smoke run (headless)",
];

// The context a printed line names, read from that line alone, so a row split over lines fails.
const TRAILING_COMMA = /,$/;
const contextOf = (line) => JSON.parse(line.replace(TRAILING_COMMA, "")).context;

// A long branch name, written as a full ref the way write-off's checkpoints write it.
const BRANCH_LENGTH = 50;
const LONG_REF = `refs/heads/${"codex/23-turn-dependabot-nuget-updates-back-on".padEnd(BRANCH_LENGTH, "x")}`;
const FIRST_RUN_ID = 46_617_941_025;
const SIZE_LINE = /^the ## Preflight checkpoint section is \d+ characters, over the 3000-character limit/;
const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };

const tenRuns = () =>
  REQUIRED_CHECKS.map((context, at) => ({
    context,
    provider: "github-actions",
    workflow: "codeql.yml",
    runId: FIRST_RUN_ID + at,
    event: "pull_request",
    ref: LONG_REF,
    headSha: HEAD_904,
    state: "present",
  }));

// The handoff as step 2 of submit-draft-pr says to write it: the base lines, then the rows in one fenced json block.
const handoffWith = (rows) =>
  [
    buildHandoff(ROWS_904),
    "## Preflight checkpoint",
    "",
    "- Base branch: main",
    `- Base commit: ${HEAD_904}`,
    "- Mergeability: mergeable, clean",
    "",
    "```json",
    rows,
    "```",
    "",
  ].join("\n");

test("ten required checks fit the checkpoint as printed, and the proofs accept it", async (t) => {
  const result = execute(t, JSON.stringify(tenRuns()));
  const printed = result.stdout.trimEnd();
  const handoff = handoffWith(printed);
  const { section } = checkpointSection(handoff);

  assert.equal(result.code, 0);
  assert.ok(section.length <= HANDOFF_LIMITS.checkpoint, `the section is ${section.length} characters`);
  const proofs = ["post-push", "finalization"].map((proof) => gate(proof, { handoff, checkpoint: null }));
  assert.deepEqual(await Promise.all(proofs), [VERIFIED, VERIFIED]);
  // The two brackets, then one line per row.
  assert.deepEqual(printed.split("\n").slice(1, -1).map(contextOf), REQUIRED_CHECKS);
});

test("the finalization proof still refuses those ten rows printed one field per line", async (t) => {
  const rows = JSON.parse(execute(t, JSON.stringify(tenRuns())).stdout);
  const handoff = handoffWith(JSON.stringify(rows, null, 2));
  const verdict = await gate("finalization", { handoff, checkpoint: null });

  assert.equal(verdict.status, 1);
  assert.match(verdict.json.remainder.join("\n"), SIZE_LINE);
});
