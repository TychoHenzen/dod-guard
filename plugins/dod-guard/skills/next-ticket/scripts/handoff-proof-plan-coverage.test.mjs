import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fixture, planOf, run, withFiles } from "./testing/handoff-proof-harness.mjs";

// The corrected issue-855 body lists T1, T2 and T3. The plans files below name no file a check searches, so the
// directory that holds each file serves as --root.
const BODY = fixture("issue-855-shape-corrected-body.md");
const TASK_LIST_JSON = /(### task-list\s+```json\n)[\s\S]*?(\n```)/u;
const WORDED = "## Step plan: T2 (v2)";
const WORDED_PLAN = `${WORDED}\n\nCommit: fix: plan T2\n\nFile: lib/b.mjs\n`;
const UNREADABLE = [
  `"${WORDED}" is not read as a step plan heading;`,
  "write '## Step plan: <task-id>' with nothing after the id",
].join(" ");
const missing = (task) => `task ${task} has no step plan: the plans file holds no '## Step plan: ${task}' heading`;
const stopped = (remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });

const refine = (plans, body = BODY) =>
  withFiles([["plans.md", plans]], ([file]) =>
    run("refinement", `--body-file=${body}`, `--plans=${file}`, `--root=${path.dirname(file)}`),
  );

test("E1: a plan heading with words after the id exits 1 and quotes the heading, not the plan above it", async () => {
  const result = await refine([planOf("T1"), WORDED_PLAN, planOf("T3")].join("\n"));

  assert.deepEqual(result, stopped([UNREADABLE, missing("T2")]));
  assert.equal(
    result.json.remainder.some((line) => line.includes("more than one Commit line")),
    false,
  );
});

test("E2: a task of the list with no plan exits 1 and is named", async () => {
  assert.deepEqual(await refine([planOf("T1"), planOf("T3")].join("\n")), stopped([missing("T2")]));
});

test("a plans file whose only heading is a worded one exits 1, not 2, and names the line and each task", async () => {
  assert.deepEqual(await refine(WORDED_PLAN), stopped([UNREADABLE, missing("T1"), missing("T2"), missing("T3")]));
});

test("Keeps: a plans file with one ordinary plan for each task of the list passes", async () => {
  const plans = [planOf("T1"), planOf("T2"), planOf("T3")].join("\n");

  assert.deepEqual(await refine(plans), { status: 0, json: { outcome: "verified", remainder: [] } });
});

test("Keeps: a repeated task id stops with the existing message and no task is reported as missing", async () => {
  const plans = [planOf("T1"), planOf("T2"), planOf("T3"), planOf("T3")].join("\n");

  assert.deepEqual(
    await refine(plans),
    stopped(["step plan T3 appears more than once; keep only its newest accepted comment"]),
  );
});

test("Keeps: an empty task list takes task-1, so only a task-1 plan satisfies the plans check", async () => {
  const base = await readFile(BODY, "utf8");
  const emptyList = base.replace(TASK_LIST_JSON, "$1[]$2");
  assert.notEqual(emptyList, base);
  const planLines = async (plans) => {
    const result = await withFiles([["body.md", emptyList]], ([body]) => refine(plans, body));
    return result.json.remainder.filter((line) => line.includes("step plan"));
  };

  assert.deepEqual(await planLines(planOf("task-1")), []);
  assert.deepEqual(await planLines(planOf("T1")), [missing("task-1")]);
});

test("Keeps: a task id written with spaces around it is satisfied by the plan under its trimmed id", async () => {
  const base = await readFile(BODY, "utf8");
  const padded = base.replace('{"id":"T2",', '{"id":" T2 ",');
  assert.notEqual(padded, base);
  const plans = [planOf("T1"), planOf("T2"), planOf("T3")].join("\n");
  const result = await withFiles([["body.md", padded]], ([body]) => refine(plans, body));

  assert.deepEqual(result, { status: 0, json: { outcome: "verified", remainder: [] } });
});
