import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { buildArgs, buildFlags } from "./lib/review-findings-build.test-support.mjs";
import { run, withDir, write } from "./lib/review-findings-cli.test-support.mjs";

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

test("build without --merge prints usage", () => {
  withDir((dir) => {
    const flags = buildArgs(buildFlags(dir)).filter((flag) => !flag.startsWith("--merge="));
    const result = run(["build", ...flags]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /--merge=<merge\.json>/);
  });
});
