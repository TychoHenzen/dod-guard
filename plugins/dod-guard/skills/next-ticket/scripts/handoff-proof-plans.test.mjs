import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fixture, PLANS_AFTER_T1, run, usage, withTempFile } from "./testing/handoff-proof-harness.mjs";

const CORRECTED = fixture("issue-855-shape-corrected-body.md");
// The body lists T1, T2 and T3, so each plans file holds a plan for all three and varies only the T1 plan.
const FENCE = "```";
const PLAN = (files) => {
  const fenced = [`${FENCE}text`, files, "Proxy check: alpha in lib", FENCE].join("\n");
  return `## Step plan: T1\n\nCommit: fix: plan T1\n\n${fenced}\n${PLANS_AFTER_T1}`;
};
const MOVE_PLAN = (files) => {
  const lines = ["## Step plan: T1", "", "Commit: refactor: move a (#1)", "", files, ""];
  return [...lines, `${FENCE}bash`, "git mv lib/a.mjs lib/c.mjs", FENCE, PLANS_AFTER_T1].join("\n");
};

async function withRoot(use) {
  const root = await mkdtemp(path.join(tmpdir(), "handoff-proof-root-"));
  try {
    await mkdir(path.join(root, "lib"));
    await writeFile(path.join(root, "lib", "a.mjs"), "alpha\n");
    await writeFile(path.join(root, "lib", "b.mjs"), "alpha\n");
    return await use(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const refine = (plans, root) => run("refinement", `--body-file=${CORRECTED}`, `--plans=${plans}`, `--root=${root}`);

test("fails the refinement proof for a proxy hit that no File line names", () =>
  withRoot((root) =>
    withTempFile("plans.md", PLAN("File: lib/a.mjs"), (plans) => {
      assert.deepEqual(refine(plans, root), {
        status: 1,
        json: {
          outcome: "actionable remainder",
          remainder: ['step plan T1 proxy check "alpha" in lib hits lib/b.mjs, which no File line names'],
        },
      });
    }),
  ));

test("verifies the same plan once every hit is a File line", () =>
  withRoot((root) =>
    withTempFile("plans.md", PLAN("File: lib/a.mjs\nFile: lib/b.mjs"), (plans) => {
      assert.deepEqual(refine(plans, root), { status: 0, json: { outcome: "verified", remainder: [] } });
    }),
  ));

test("fails the refinement proof for a git mv whose new path no File line names", () =>
  withRoot((root) =>
    withTempFile("plans.md", MOVE_PLAN("File: lib/a.mjs"), (plans) => {
      assert.deepEqual(refine(plans, root), {
        status: 1,
        json: {
          outcome: "actionable remainder",
          remainder: ["step plan T1 moves lib/a.mjs to lib/c.mjs with git mv, but no File line names lib/c.mjs"],
        },
      });
    }),
  ));

test("verifies the plan once both sides have a File line", () =>
  withRoot((root) =>
    withTempFile("plans.md", MOVE_PLAN("File: lib/a.mjs\nFile: lib/c.mjs"), (plans) => {
      assert.deepEqual(refine(plans, root), { status: 0, json: { outcome: "verified", remainder: [] } });
    }),
  ));

test("exits 2 for a missing --root or --plans, a plans file with no heading, and --plans on post-push", () =>
  withTempFile("plans.md", "File: lib/a.mjs\n", (plans) => {
    const body = `--body-file=${CORRECTED}`;
    assert.deepEqual(run("refinement", body, "--root=."), usage(["--root only applies with --plans"]));
    assert.deepEqual(
      run("refinement", body, `--plans=${plans}`),
      usage(["--plans needs --root=<dir>, the checkout the plans' paths resolve in"]),
    );
    assert.deepEqual(
      run("refinement", body, `--plans=${plans}`, "--root=."),
      usage(["--plans file holds no '## Step plan: <task-id>' heading"]),
    );
    assert.deepEqual(run("post-push", `--plans=${plans}`), usage(["unknown option --plans"]));
  }));
