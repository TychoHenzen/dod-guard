// The REST calls that read and write the description: the text goes out as a raw field.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { descriptionApi } from "./description-api.mjs";
import { ISSUE_NUMBER, PULL_NUMBER } from "./harness/described-pull.mjs";

test("the description is read and written with raw REST fields", () => {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return { status: 0, stdout: JSON.stringify({ body: "@owner" }), stderr: "" };
  };
  const api = descriptionApi("owner/repo", runner);
  const pull = `repos/owner/repo/pulls/${PULL_NUMBER}`;

  api.writePullBody(PULL_NUMBER, "@owner");

  assert.deepEqual(calls[0], ["api", "--method", "PATCH", pull, "-f", "body=@owner"]);
  assert.equal(api.readPullBody(PULL_NUMBER), "@owner");
  assert.equal(api.readIssueBody(ISSUE_NUMBER), "@owner");
  assert.deepEqual(calls.slice(1), [
    ["api", pull],
    ["api", `repos/owner/repo/issues/${ISSUE_NUMBER}`],
  ]);
});
