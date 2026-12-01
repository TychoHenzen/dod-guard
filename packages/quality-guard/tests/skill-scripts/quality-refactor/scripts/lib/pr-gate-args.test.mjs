import assert from "node:assert/strict";
import test from "node:test";
import { parseArgs } from "#quality-guard-pr-gate-args";

const required = ["--base=main"];

test("parseArgs requires a base ref and rejects --root", () => {
  assert.match(parseArgs([]).error, /--base/);
  assert.equal(parseArgs(["--base=main"]).error, undefined);
  assert.match(
    parseArgs(["--base=main", "--root=packages"]).error,
    /excludePaths/,
  );
  assert.match(parseArgs(["--bogus"]).error, /unknown argument/);
});

test("parseArgs keeps every exclude, plus the generated defaults", () => {
  const options = parseArgs(["--base=main", "--exclude=/gen/"]);
  assert.ok(options.excludes.includes("/gen/"));
  assert.ok(options.excludes.includes("/dist-test/"));
});

test("parseArgs defaults: block medium, fix 1 medium/high or 3 low", () => {
  const options = parseArgs(required);
  assert.equal(options.blockOn, "medium");
  assert.equal(options.fixMediumHigh, 1);
  assert.equal(options.fixLow, 3);
});

test("parseArgs accepts the policy and output flags", () => {
  const options = parseArgs([
    ...required,
    "--block-on=high",
    "--fix-medium-high=2",
    "--fix-low=4",
    "--report=out/report.md",
    "--comment=out/comment.md",
    "--report-link=https://example.test/run/1",
  ]);
  assert.equal(options.error, undefined);
  assert.equal(options.blockOn, "high");
  assert.equal(options.fixMediumHigh, 2);
  assert.equal(options.fixLow, 4);
  assert.equal(options.report, "out/report.md");
  assert.equal(options.comment, "out/comment.md");
  assert.equal(options.reportLink, "https://example.test/run/1");
});

test("parseArgs rejects bad policy values", () => {
  assert.match(
    parseArgs([...required, "--block-on=severe"]).error,
    /--block-on/,
  );
  assert.match(
    parseArgs([...required, "--fix-low=many"]).error,
    /whole number/,
  );
});

test("parseArgs reads per-rule thresholds and rejects bad ones", () => {
  const options = parseArgs([...required, "--rule-block-on=line-length:high"]);
  assert.equal(options.error, undefined);
  assert.deepEqual(options.ruleBlockOn, { "line-length": "high" });
  assert.match(
    parseArgs([...required, "--rule-block-on=line-length"]).error,
    /--rule-block-on/,
  );
  assert.match(
    parseArgs([...required, "--rule-block-on=line-length:loud"]).error,
    /--rule-block-on/,
  );
});
