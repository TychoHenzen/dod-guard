import assert from "node:assert/strict";
import test from "node:test";
import { runCli } from "./closure.mjs";
import { capture, saved, savedText } from "./fixtures/closure-cli.mjs";
import { quotingComment } from "./lib/harness/closure-bodies.mjs";
import { mergeResult, REPOSITORY } from "./lib/harness/closure-deliveries.mjs";
import { fakeGitHub } from "./lib/harness/closure-fake-github.mjs";
import { patchesTo } from "./lib/harness/closure-reads.mjs";
import { HANDOFF } from "./lib/harness/closure-record-handoff.mjs";
import { recordedSnapshot } from "./lib/harness/closure-snapshots.mjs";

test("apply and record run through the injected gh runner", async () => {
  const snapshot = recordedSnapshot({ roots: [840] });
  const github = fakeGitHub(snapshot);
  const applyIo = capture();
  const snapshotFile = await saved("snapshot.json", snapshot);
  assert.equal(
    runCli(["apply", `--snapshot=${snapshotFile}`], { runner: github.runner, ...applyIo }),
    0,
    applyIo.text.err,
  );
  assert.deepEqual(JSON.parse(applyIo.text.out).applied, [777]);

  const result = mergeResult([840]);
  const recordIo = capture();
  const argv = [
    "record",
    `--repository=${REPOSITORY}`,
    `--result=${await saved("result.json", result)}`,
    `--handoff-file=${await savedText("handoff.md", HANDOFF)}`,
  ];
  assert.equal(runCli(argv, { runner: github.runner, ...recordIo }), 0, recordIo.text.err);
  assert.deepEqual(JSON.parse(recordIo.text.out).records, [{ issue: 840, action: "unchanged" }]);
});

test("the shipped record command posts its own record and leaves a quoting handoff unchanged", async () => {
  const snapshot = recordedSnapshot({ roots: [840] });
  snapshot.issues.find(({ number }) => number === 840).comments = [quotingComment(7001)];
  const github = fakeGitHub(snapshot);
  const handoff = github.state.issues.get(840).comments[0].body;
  const result = mergeResult([840]);
  const argv = [
    "record",
    `--repository=${REPOSITORY}`,
    `--result=${await saved("result.json", result)}`,
    `--handoff-file=${await savedText("handoff.md", HANDOFF)}`,
  ];

  const first = capture();
  assert.equal(runCli(argv, { runner: github.runner, ...first }), 0, first.text.err);
  assert.deepEqual(JSON.parse(first.text.out).records, [{ issue: 840, action: "posted" }]);
  assert.equal(github.state.issues.get(840).comments[0].body, handoff);
  assert.deepEqual(patchesTo(github, 7001), []);

  const second = capture();
  assert.equal(runCli(argv, { runner: github.runner, ...second }), 0, second.text.err);
  assert.deepEqual(JSON.parse(second.text.out).records, [{ issue: 840, action: "unchanged" }]);
  assert.equal(github.state.issues.get(840).comments[0].body, handoff);
  assert.deepEqual(patchesTo(github, 7001), []);
  assert.equal(github.state.issues.get(840).comments.length, 2);
});

test("record accepts an empty --children list", async () => {
  const snapshot = recordedSnapshot({ roots: [840] });
  const result = await saved("result.json", mergeResult([840]));
  const handoff = await savedText("handoff.md", HANDOFF);
  const withEmpty = capture();
  const emptyGitHub = fakeGitHub(snapshot);
  assert.equal(
    runCli(["record", `--repository=${REPOSITORY}`, `--result=${result}`, `--handoff-file=${handoff}`, "--children="], {
      runner: emptyGitHub.runner,
      ...withEmpty,
    }),
    0,
    withEmpty.text.err,
  );
  const without = capture();
  const plainGitHub = fakeGitHub(snapshot);
  assert.equal(
    runCli(["record", `--repository=${REPOSITORY}`, `--result=${result}`, `--handoff-file=${handoff}`], {
      runner: plainGitHub.runner,
      ...without,
    }),
    0,
    without.text.err,
  );
  assert.deepEqual(JSON.parse(withEmpty.text.out).records, JSON.parse(without.text.out).records);
});
