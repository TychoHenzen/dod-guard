import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { planHash } from "./lib/plan-hash.mjs";
import { buildArgs, buildFlags, HEAD, PLAN } from "./lib/review-findings-build.test-support.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";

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
