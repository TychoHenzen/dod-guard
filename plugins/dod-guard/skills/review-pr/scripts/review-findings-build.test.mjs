import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { planHash } from "./lib/plan-hash.mjs";
import { buildArgs, buildFlags, HEAD, PLAN } from "./lib/review-findings-build.test-support.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";
import { unanchoredInputs } from "./lib/review-findings-unanchored.test-support.mjs";
import { pbiJson } from "./lib/review-pr.test-support.mjs";

const ONE_CRITERION = "## Acceptance criteria\n\n- [ ] AC-01 The review posts once\n";

test("build writes a COMMENT payload and prints its body length", () => {
  withDir((dir) => {
    const paths = buildFlags(dir);
    const result = run(["build", ...buildArgs(paths)]);
    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(readFileSync(paths.out, "utf8"));
    assert.equal(payload.event, "COMMENT");
    assert.equal(JSON.parse(result.stdout).bodyLength, payload.body.length);
    assert.ok(!payload.body.includes("Review plan slots"), payload.body);
  });
});

test("build refuses a merge output naming an unknown J id and writes nothing", () => {
  withDir((dir) => {
    const groups = [{ members: ["J9"], representative: "J9" }];
    const merge = write(dir, "unknown-merge.json", { groups, scanner: [] });
    const paths = { ...buildFlags(dir), merge };
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /merge pass output is refused; do not post: .*unknown J id "J9"/);
    assert.equal(existsSync(paths.out), false);
  });
});

test("build refuses a scanner DROP for a pre-existing reason and writes nothing", () => {
  withDir((dir) => {
    const where = { file: "src/a.mjs", line: 1, rule: "line-length" };
    const violation = { ...where, severity: "high", message: "line is 121 chars" };
    const scanner = [{ ids: ["S1"], status: "DROP", reason: "pre-existing", answer: "D1" }];
    const scan = write(dir, "violation-scan.json", { violations: [violation] });
    const merge = write(dir, "drop-merge.json", { groups: [], scanner });
    const paths = { ...buildFlags(dir), scan, merge };
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /do not post: .*S1 DROP reason "pre-existing"/);
    assert.equal(existsSync(paths.out), false);
  });
});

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

test("build without --merge prints usage", () => {
  withDir((dir) => {
    const flags = buildArgs(buildFlags(dir)).filter((flag) => !flag.startsWith("--merge="));
    const result = run(["build", ...flags]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /--merge=<merge\.json>/);
  });
});

test("build refuses an answers file stamped for another plan and writes nothing", () => {
  withDir((dir) => {
    const paths = buildFlags(dir);
    write(dir, "answers.json", { planHash: "0".repeat(16), headSha: HEAD, answers: [] });
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Answers file is stale: planHash/);
    assert.equal(existsSync(paths.out), false);
  });
});

// The stamp differs from HEAD, which the build receives as --head.
test("build refuses an answers file stamped for another head and writes nothing", () => {
  withDir((dir) => {
    const paths = buildFlags(dir);
    write(dir, "answers.json", { planHash: planHash(PLAN), headSha: "e".repeat(40), answers: [] });
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /stale: headSha/);
    assert.equal(existsSync(paths.out), false);
  });
});

test("build without --answers prints usage", () => {
  withDir((dir) => {
    const flags = buildArgs(buildFlags(dir)).filter((flag) => !flag.startsWith("--answers="));
    const result = run(["build", ...flags]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /--answers=<answers\.json>/);
  });
});

// The answers file is stamped for the crowded plan, so only the cap can refuse it.
test("build refuses an over-limit plan and writes nothing", () => {
  withDir((dir) => {
    const [first, ...others] = PLAN;
    const crowded = [{ ...first, questions: [...first.questions, { ...first.questions[0], id: "F3" }] }, ...others];
    const paths = {
      ...buildFlags(dir),
      plan: write(dir, "crowded-plan.json", crowded),
      answers: write(dir, "answers.json", { planHash: planHash(crowded), headSha: HEAD, answers: [] }),
    };
    const result = run(["build", ...buildArgs(paths)]);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes("the limit is 2"), result.stderr);
    assert.equal(existsSync(paths.out), false);
  });
});

test("build names a malformed sub-issue file", () => {
  withDir((dir) => {
    const paths = buildFlags(dir);
    const subs = write(dir, "sub-issues.json", "{not json");
    const result = run(["build", ...buildArgs({ ...paths, subs })]);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(subs), result.stderr);
  });
});

test("build names a missing PBI file", () => {
  withDir((dir) => {
    const paths = buildFlags(dir);
    const missing = join(dir, "missing.json");
    const result = run(["build", ...buildArgs({ ...paths, pbi: missing })]);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(missing), result.stderr);
  });
});

test("build refuses a flag it does not take", () => {
  withDir((dir) => {
    const result = run(["build", ...buildArgs(buildFlags(dir)), "--extra=1"]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /Usage:/);
  });
});
