// finalization holds the ## Preflight checkpoint rows to the contexts the base branch's protection requires (#1461).
import assert from "node:assert/strict";
import test from "node:test";
import {
  BODY_TEXT,
  buildHandoff,
  checkpointRows,
  gate,
  HEAD_904,
  PROTECTION_904,
  protectionFor,
  ROWS_904,
  run,
  usage,
  withCheckpoint,
  withFiles,
} from "./testing/handoff-proof-harness.mjs";

const FIVE = ["build-test", "plugin-config", "static-analysis", "package-integrity", "quality-guard"];
const rowsFor = (contexts, state = "present") =>
  contexts.map((context) => ({ ...checkpointRows(HEAD_904, state)[0], context }));
const stops = (remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });
const noRow = (context) => `required context ${context} has no row in the preflight checkpoint`;
const notRequired = (context) =>
  `preflight checkpoint has a row for ${context}, which the base branch does not require`;
const NONE_REQUIRED =
  "the base branch's protection lists no required checks, so the preflight checkpoint has none to be complete against";

test("E1: required checks with no row stop finalization, and each is named", async () => {
  const result = await gate("finalization", {
    protection: protectionFor(FIVE),
    checkpoint: rowsFor(["build-test", "quality-guard"]),
  });

  assert.deepEqual(result, stops([noRow("plugin-config"), noRow("static-analysis"), noRow("package-integrity")]));
});

test("E2: a row for a check the base branch does not require stops finalization, and names it", async () => {
  const result = await gate("finalization", { checkpoint: rowsFor(["build-test", "quality-guard", "codeql"]) });

  assert.deepEqual(result, stops([notRequired("codeql")]));
});

test("a missing context and an extra row are both named in one run", async () => {
  const result = await gate("finalization", { checkpoint: rowsFor(["build-test", "codeql"]) });

  assert.deepEqual(result, stops([noRow("quality-guard"), notRequired("codeql")]));
});

test("Keeps: one passing row at the head for every required check, and no other row, passes", async () => {
  const result = await gate("finalization", { protection: protectionFor(FIVE), checkpoint: rowsFor(FIVE) });

  assert.deepEqual(result, { status: 0, json: { outcome: "verified", remainder: [] } });
});

test("Keeps: a repository whose protection requires other checks is judged against its own list", async () => {
  const protection = protectionFor(["lint", "unit"]);

  assert.deepEqual(await gate("finalization", { protection, checkpoint: rowsFor(["lint", "unit"]) }), {
    status: 0,
    json: { outcome: "verified", remainder: [] },
  });
  assert.deepEqual(
    await gate("finalization", { protection, checkpoint: rowsFor(["build-test", "quality-guard"]) }),
    stops([noRow("lint"), noRow("unit"), notRequired("build-test"), notRequired("quality-guard")]),
  );
});

test("reads the contexts list when the protection has no checks list", async () => {
  const protection = { strict: true, contexts: ["build-test", "quality-guard"], checks: [] };

  assert.deepEqual(await gate("finalization", { protection }), {
    status: 0,
    json: { outcome: "verified", remainder: [] },
  });
});

test("Keeps: a pending row bound to the head, and a row at another head, still stop and name their check", async () => {
  const [build, guard] = checkpointRows();
  const pending = await gate("finalization", { checkpoint: [build, { ...guard, state: "pending" }] });
  const stale = await gate("finalization", { checkpoint: [build, { ...guard, headSha: "deadbeef" }] });

  assert.deepEqual(pending, stops(["required context quality-guard is pending"]));
  assert.deepEqual(stale, stops([`required context quality-guard is bound to deadbeef, expected ${HEAD_904}`]));
});

test("Keeps: a base branch with no required checks still stops, however it is saved", async () => {
  for (const protection of [{ checks: [], contexts: [] }, {}, { message: "Branch not protected" }]) {
    // biome-ignore lint/performance/noAwaitInLoops: Each case runs the proof once.
    const result = await gate("finalization", { protection });

    assert.equal(result.status, 1, JSON.stringify(protection));
    assert.ok(result.json.remainder.includes(NONE_REQUIRED), JSON.stringify(result.json));
  }
});

test("Keeps: a checkpoint with no rows still stops finalization", async () => {
  const result = await gate("finalization", { checkpoint: [] });

  assert.equal(result.status, 1);
  assert.ok(
    result.json.remainder.includes("preflight checkpoint has no required context row"),
    JSON.stringify(result.json),
  );
});

test("a malformed row is named as malformed and is not also reported as a missing context", async () => {
  const [build, guard] = checkpointRows();
  const { state: _state, ...noState } = guard;
  const result = await gate("finalization", { checkpoint: [build, noState] });

  assert.deepEqual(result, stops(["preflight checkpoint row 2 is malformed"]));
});

test("post-push never reads the record, so it takes no protection file", async () => {
  const result = await withFiles(
    [
      ["body.md", BODY_TEXT],
      ["handoff.md", buildHandoff(ROWS_904)],
      ["protection.json", JSON.stringify(PROTECTION_904)],
    ],
    ([body, handoff, protection]) =>
      run(
        "post-push",
        `--body-file=${body}`,
        `--handoff-file=${handoff}`,
        `--head-sha=${HEAD_904}`,
        `--protection-file=${protection}`,
      ),
  );

  assert.deepEqual(result, usage(["unknown option --protection-file"]));
});

test("finalization exits 2 when --protection-file is missing, unreadable, not JSON, or not an object", async () => {
  const handoff = withCheckpoint(buildHandoff(ROWS_904), checkpointRows());
  const files = [
    ["body.md", BODY_TEXT],
    ["handoff.md", handoff],
    ["list.json", "[]"],
    ["text.json", "not json"],
    ["utf16.json", Buffer.from(JSON.stringify(PROTECTION_904), "utf16le")],
  ];
  await withFiles(files, ([body, handoffFile, list, text, utf16]) => {
    const finalization = (...extra) =>
      run("finalization", `--body-file=${body}`, `--handoff-file=${handoffFile}`, `--head-sha=${HEAD_904}`, ...extra);

    assert.deepEqual(finalization(), usage(["--protection-file=<path> is required"]));
    assert.deepEqual(finalization("--protection-file="), usage(["--protection-file=<path> is required"]));
    assert.deepEqual(
      finalization(`--protection-file=${body}.gone`),
      usage([`cannot read --protection-file ${body}.gone`]),
    );
    assert.deepEqual(finalization(`--protection-file=${text}`), usage(["--protection-file is not valid JSON"]));
    assert.deepEqual(finalization(`--protection-file=${list}`), usage(["--protection-file must hold a JSON object"]));
    assert.deepEqual(
      finalization(`--protection-file=${utf16}`),
      usage([`--protection-file ${utf16} is not UTF-8 text; save it as UTF-8`]),
    );
  });
});

test("finalization reads a protection file saved as UTF-16 with a byte-order mark", async () => {
  // biome-ignore lint/style/noMagicNumbers: The two bytes of a little-endian UTF-16 byte-order mark.
  const marked = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(PROTECTION_904), "utf16le")]);
  const handoff = withCheckpoint(buildHandoff(ROWS_904), checkpointRows());
  const result = await withFiles(
    [
      ["body.md", BODY_TEXT],
      ["handoff.md", handoff],
      ["protection.json", marked],
    ],
    ([body, handoffFile, protection]) =>
      run(
        "finalization",
        `--body-file=${body}`,
        `--handoff-file=${handoffFile}`,
        `--head-sha=${HEAD_904}`,
        `--protection-file=${protection}`,
      ),
  );

  assert.deepEqual(result, { status: 0, json: { outcome: "verified", remainder: [] } });
});
