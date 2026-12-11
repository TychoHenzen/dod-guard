import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { normalizeGitHubHierarchy } from "./lib/issue-hierarchy.mjs";
import { IssueShapeError } from "./lib/issue-shape.mjs";

const SCRIPT = fileURLToPath(new URL("fix-support.mjs", import.meta.url));
const USAGE_EXIT = 3;
const EXPECTED_SHAPE = /expects one issue object with a numeric "number"/;
const GRAPHQL_HINT = /a whole GraphQL response; pass its data\.repository\.issue/;
const HIERARCHY_USAGE = /fix-support\.mjs normalize-github-hierarchy --input=<issue\.json>/;
const ISSUE = {
  body: "## Outcome\nWorks.\n\n## Acceptance criteria\n- [ ] Visible result\n",
  number: 33,
  state: "OPEN",
  subIssues: { nodes: [{ body: "Details", number: 34, state: "OPEN", title: "Fix findings" }] },
  title: "Review pull requests",
  url: "https://github.com/owner/repo/issues/33",
};
const EDGES_SHAPE = /got subIssues as an object with keys edges$/m;
const savedDirectories = [];

function savedJson(value) {
  const directory = mkdtempSync(join(tmpdir(), "hierarchy-shape-"));
  savedDirectories.push(directory);
  const path = join(directory, "issue.json");
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function normalizeFile(value) {
  return spawnSync(process.execPath, [SCRIPT, "normalize-github-hierarchy", `--input=${savedJson(value)}`], {
    encoding: "utf8",
  });
}

after(() => {
  for (const directory of savedDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a whole GraphQL response stops with exit 3 and names the expected issue object", () => {
  const run = normalizeFile({ data: { repository: { issue: ISSUE } } });
  assert.equal(run.status, USAGE_EXIT);
  assert.equal(run.stdout, "");
  assert.match(run.stderr, EXPECTED_SHAPE);
  assert.match(run.stderr, GRAPHQL_HINT);
  assert.match(run.stderr, HIERARCHY_USAGE);
});

test("a bare issue object still normalizes with its acceptance criteria and work items", () => {
  const run = normalizeFile(ISSUE);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), {
    acceptanceCriteria: "- [ ] Visible result",
    body: ISSUE.body,
    number: 33,
    state: "OPEN",
    title: "Review pull requests",
    url: "https://github.com/owner/repo/issues/33",
    workItems: [{ body: "Details", number: 34, state: "OPEN", title: "Fix findings" }],
  });
});

test("an issue whose body is null normalizes to an empty body", () => {
  const result = normalizeGitHubHierarchy({ body: null, number: 33, state: "OPEN", title: "Empty" });
  assert.deepEqual([result.body, result.acceptanceCriteria, result.workItems], ["", "", []]);
});

test("an array, a list of issues or a non-string body is not an issue object", () => {
  for (const input of [[ISSUE], { issues: [ISSUE] }, { ...ISSUE, body: { text: "x" } }, null, "33"]) {
    assert.throws(
      () => normalizeGitHubHierarchy(input),
      (error) => {
        assert.ok(error instanceof IssueShapeError, String(error));
        assert.match(error.message, EXPECTED_SHAPE);
        return true;
      },
    );
  }
});

test("sub-issues saved from an edges query stop with exit 3 and name the subIssues shape", () => {
  const run = normalizeFile({ ...ISSUE, subIssues: { edges: [{ node: ISSUE.subIssues.nodes[0] }] } });
  assert.equal(run.status, USAGE_EXIT);
  assert.equal(run.stdout, "");
  assert.match(run.stderr, EXPECTED_SHAPE);
  assert.match(run.stderr, EDGES_SHAPE);
});
