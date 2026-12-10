// Which run records a pull request description holds for each pending exact-head CI check.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAFT_HEAD, MERGED_HEAD } from "./harness/described-pull.mjs";
import { recordedRuns, runsAtHead } from "./pending-ci-records.mjs";

const SHORT = 8;

test("each copied line gives its check the runs it records, in description order", () => {
  const description = [
    "## Verification",
    `- Pending exact-head CI: consumer suite, run 11 passed at ${DRAFT_HEAD}, run 12 passed at ${MERGED_HEAD}.`,
    `Pending exact-head CI, outside the matrix: build-test, plugin-config, run 13 passed at \`${MERGED_HEAD}\`.`,
  ].join("\n");

  assert.deepEqual(recordedRuns(description, ["consumer suite", "build-test, plugin-config.", "pull request CI run"]), [
    {
      check: "consumer suite",
      described: true,
      runs: [
        { runId: "11", headSha: DRAFT_HEAD },
        { runId: "12", headSha: MERGED_HEAD },
      ],
    },
    { check: "build-test, plugin-config.", described: true, runs: [{ runId: "13", headSha: MERGED_HEAD }] },
    { check: "pull request CI run", described: false, runs: [] },
  ]);
});

test("a line goes to the longest check it starts with, never to a check that only begins it", () => {
  const description = `- Pending exact-head CI: consumer suite on Windows, run 21 passed at ${MERGED_HEAD}.`;

  const [plain, windows] = recordedRuns(description, ["consumer suite", "consumer suite on Windows"]);

  assert.equal(plain.described, false);
  assert.deepEqual(windows.runs, [{ runId: "21", headSha: MERGED_HEAD }]);
});

test("a fenced line is quoted text and records nothing", () => {
  const description = [
    "```text",
    `Pending exact-head CI: consumer suite, run 31 passed at ${MERGED_HEAD}.`,
    "```",
  ].join("\n");

  assert.deepEqual(recordedRuns(description, ["consumer suite"]), [
    { check: "consumer suite", described: false, runs: [] },
  ]);
});

test("a record names the head in full or by a prefix, never another commit", () => {
  const runs = [
    { runId: "41", headSha: MERGED_HEAD.slice(0, SHORT) },
    { runId: "42", headSha: DRAFT_HEAD },
    { runId: "43", headSha: MERGED_HEAD },
  ];

  assert.deepEqual(
    runsAtHead(runs, MERGED_HEAD).map(({ runId }) => runId),
    ["41", "43"],
  );
});
