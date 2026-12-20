import assert from "node:assert/strict";
import { test } from "node:test";
import { EXIT } from "./ci-wait.mjs";
import { checkRun, checks, REPOSITORY, runMain, SHA } from "./harness/ci-wait-support.mjs";

const BASE = [`--repository=${REPOSITORY}`, `--sha=${SHA}`, "--attempts=1"];

test("main returns 1 and prints FAILED when a later skipped or neutral run follows a failure", async () => {
  for (const conclusion of ["skipped", "neutral"]) {
    const failed = await runMain(
      [checks([checkRun(10, "completed", "failure"), checkRun(11, "completed", conclusion)])],
      BASE,
    );
    assert.equal(failed.code, EXIT.failed);
    assert.ok(failed.printed.includes("FAILED: build-test"));
  }
});

test("main returns 0 when a success follows a failure of the same name", async () => {
  const passed = await runMain(
    [checks([checkRun(10, "completed", "failure"), checkRun(11, "completed", "success")])],
    BASE,
  );
  assert.equal(passed.code, EXIT.passed);
});
