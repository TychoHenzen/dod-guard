import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { planHash } from "./lib/plan-hash.mjs";
import { buildArgs, buildFlags, HEAD } from "./lib/review-findings-build.test-support.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";
import { unanchoredInputs } from "./lib/review-findings-unanchored.test-support.mjs";
import { pbiJson } from "./lib/review-pr.test-support.mjs";

const ONE_CRITERION = "## Acceptance criteria\n\n- [ ] AC-01 The review posts once\n";

function unanchoredPaths(dir) {
  const { plan, results, merge, diff } = unanchoredInputs("MAJOR");
  // buildFlags writes its own answers.json, so it runs first and the stamped one replaces it.
  const base = buildFlags(dir);
  const answers = write(dir, "answers.json", { planHash: planHash(plan), headSha: HEAD, answers: [] });
  return {
    ...base,
    plan: write(dir, "plan.json", plan),
    results: write(dir, "results.json", results),
    merge: write(dir, "merge.json", merge),
    diff: write(dir, "unified0.diff", diff),
    pbi: write(dir, "one-criterion-pbi.json", pbiJson({ body: ONE_CRITERION })),
    answers,
  };
}

test("build refuses a MAJOR finding with no diff line when no file is named for its comment", () => {
  withDir((dir) => {
    const paths = unanchoredPaths(dir);
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      /1 finding\(s\) need a whole-file comment.*Nothing was posted; rerun build with --files-out/,
    );
    assert.equal(existsSync(paths.out), false);
  });
});

test("build writes a MAJOR finding with no diff line to --files-out, not to the review payload", () => {
  withDir((dir) => {
    const paths = unanchoredPaths(dir);
    const filesOut = join(dir, "file-comments.json");
    const result = run(["build", ...buildArgs(paths), `--files-out=${filesOut}`]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).wholeFile, 1);
    assert.deepEqual(JSON.parse(readFileSync(paths.out, "utf8")).comments, []);
    const [comment] = JSON.parse(readFileSync(filesOut, "utf8"));
    assert.deepEqual([comment.path, comment.subject_type], ["docs/new.md", "file"]);
  });
});
