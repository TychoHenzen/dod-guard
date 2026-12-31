import assert from "node:assert/strict";
import test from "node:test";
import { mergePullRequest } from "./pull-requests.mjs";
import { okResponse } from "./github-client.test-support.mjs";

const guardedPull = { repository: "owner/repo", pullNumber: 24, expectedHead: "head-1" };

function jsonResponse(value) {
  return okResponse(JSON.stringify(value));
}

function recordingRunner(respond) {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return respond(args);
  };
  return { calls, runner };
}

function mergeRunner(put) {
  return recordingRunner((args) => {
    if (args.includes("PUT") && args.some((arg) => arg.endsWith("/merge"))) return put;
    throw new Error(`Unexpected command: ${args.join(" ")}`);
  });
}

test("explicit squash pins the accepted head and includes only the approved clean message", () => {
  const { calls, runner } = mergeRunner(jsonResponse({ merged: true, sha: "squash-sha" }));
  const clean = { title: "Clean guarded delivery", body: "Verified final changes." };
  mergePullRequest({ ...guardedPull, ...clean, method: "squash" }, runner);
  assert.deepEqual(calls, [
    [
      "api",
      "--method",
      "PUT",
      "repos/owner/repo/pulls/24/merge",
      "-f",
      "sha=head-1",
      "-f",
      "merge_method=squash",
      "-f",
      `commit_title=${clean.title}`,
      "-f",
      `commit_message=${clean.body}`,
    ],
  ]);
  const normal = mergeRunner(jsonResponse({ merged: true, sha: "merge-sha" }));
  mergePullRequest(guardedPull, normal.runner);
  assert.deepEqual(normal.calls[0].slice(-4), ["-f", "sha=head-1", "-f", "merge_method=merge"]);
});

test("squash without explicit message or unsupported method makes no provider request", () => {
  const { calls, runner } = mergeRunner(jsonResponse({ merged: true }));
  assert.throws(() => mergePullRequest({ ...guardedPull, method: "squash" }, runner), {
    code: "squash_message_missing",
  });
  assert.throws(() => mergePullRequest({ ...guardedPull, method: "rebase" }, runner), { code: "invalid_merge_method" });
  assert.equal(calls.length, 0);
});
