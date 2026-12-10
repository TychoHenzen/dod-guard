import assert from "node:assert/strict";
import test from "node:test";
import { runCli } from "./closure.mjs";
import { capture, saved, savedText } from "./fixtures/closure-cli.mjs";
import { DELIVERIES, mergeResult, REPOSITORY } from "./lib/harness/closure-deliveries.mjs";
import { HANDOFF } from "./lib/harness/closure-record-handoff.mjs";

test("record rejects a malformed --children list before any call", async () => {
  const result = await saved("result.json", {
    pullNumber: DELIVERIES[840].pull,
    trustedHead: DELIVERIES[840].head,
    mergeCommitSha: DELIVERIES[840].merge,
    linkedIssues: [{ number: 840 }],
  });
  const handoff = await savedText("handoff.md", HANDOFF);
  for (const flag of ["--children=12,abc", "--children=12,", "--children=0", "--children=-3", "--children"]) {
    const calls = [];
    const runner = (args) => {
      calls.push(args);
      return { status: 0, stdout: "", stderr: "" };
    };
    const io = capture();
    const argv = ["record", `--repository=${REPOSITORY}`, `--result=${result}`, `--handoff-file=${handoff}`, flag];
    assert.equal(runCli(argv, { runner, ...io }), 2, flag);
    assert.match(io.text.err, /usage: closure\.mjs plan --snapshot=<file\.json>/, flag);
    assert.deepEqual(calls, [], flag);
  }
});

test("record rejects the removed --matrix option", async () => {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return { status: 0, stdout: "", stderr: "" };
  };
  const io = capture();
  const argv = [
    "record",
    `--repository=${REPOSITORY}`,
    `--result=${await saved("result.json", mergeResult([840]))}`,
    `--handoff-file=${await savedText("handoff.md", HANDOFF)}`,
    `--matrix=${await saved("matrix.json", [{ id: "AC-01", status: "pass" }])}`,
  ];
  assert.equal(runCli(argv, { runner, ...io }), 2);
  assert.match(io.text.err, /usage: closure\.mjs plan/);
  assert.deepEqual(calls, []);
});

test("record names a handoff with no matrix", async () => {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return { status: 0, stdout: "", stderr: "" };
  };
  const io = capture();
  const argv = [
    "record",
    `--repository=${REPOSITORY}`,
    `--result=${await saved("result.json", mergeResult([840]))}`,
    `--handoff-file=${await savedText("handoff.md", "## Implementation handoff\n")}`,
  ];
  assert.equal(runCli(argv, { runner, ...io }), 1);
  assert.match(io.text.err, /handoff has no ## Acceptance matrix section/);
  assert.deepEqual(calls, []);
});
