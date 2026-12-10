// How the linked-issue reader names the repository of each closing issue. Issue #1413.
// biome-ignore-all lint/correctness/noNodejsModules: node:test and node:assert are the test harness
import assert from "node:assert/strict";
import { test } from "node:test";
import { readLinkedIssues } from "./linked-issues.mjs";

// GitHub repository names ignore letter case, so a reference that spells out the pull request's own repository
// names the same issue as "#12" and keeps the pull request's own spelling (issue #1413, design decision 2).
test("a closing reference that names the pull request's own repository in full is the same issue as #N", () => {
  const pullNumber = 5;
  const reads = [];
  const replies = {
    "repos/TychoHenzen/dod-guard/pulls/5": {
      body: "Closes #12, fixes tychohenzen/DOD-guard#12, closes TychoHenzen/other#84",
    },
    "repos/TychoHenzen/dod-guard/pulls/5/commits?per_page=100": [[]],
    "repos/TychoHenzen/dod-guard/issues/12": { state: "closed", url: "own" },
  };
  const runner = (args) => {
    const endpoint = args.at(-1);
    reads.push(endpoint);
    return { status: 0, stderr: "", stdout: JSON.stringify(replies[endpoint]) };
  };

  assert.deepEqual(readLinkedIssues("TychoHenzen/dod-guard", pullNumber, runner), {
    linkedIssues: [{ number: 12, state: "CLOSED", url: "own" }],
    skippedIssues: [{ issue: "TychoHenzen/other#84", reason: "the issue belongs to another repository" }],
  });
  assert.equal(reads.filter((endpoint) => endpoint.endsWith("/issues/12")).length, 1);
  assert.deepEqual(
    reads.filter((endpoint) => endpoint.includes("TychoHenzen/other")),
    [],
  );
});
