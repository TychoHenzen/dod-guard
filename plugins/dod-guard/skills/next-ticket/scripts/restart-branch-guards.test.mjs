// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the CLI runs as a Node.js process
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { git, withDatedRepo } from "../../../lib/harness/dated-repo.mjs";
import { makeScenario, runCli, runRestart } from "./testing/restart-repo.mjs";

const TITLE = "chore: restart #645 from master after a superseded design";
const TRAILER = "Co-Authored-By: A Helper <helper@example.com>";
const NOT_CLEAN = /working tree is not clean/u;
const DETACHED = /HEAD is detached/u;
const NO_TRUNK = /origin\/trunk/u;
const NO_ISSUE = /--issue=<n> is required/u;
const BAD_ISSUE = /--issue must be an issue number/u;
const UNKNOWN_OPTION = /unknown option --force/u;
const BARE_WORD = /--name=value flags/u;
const BARE_ATTRIBUTION = /--attribution=<line> needs a value/u;
const WRONG_BRANCH = /is not the issue branch codex\/645-<slug>/u;

test("a restore that leaves a difference from master stops with restart-not-clean and commits nothing", async () => {
  await withDatedRepo((root) => {
    const { oldTip } = makeScenario(root);
    // git restore with the pathspec "." covers only the folder it runs in, so a root below the top level of the
    // checkout leaves the rest of the tree as it was.
    const result = runRestart(root, [`--root=${path.join(root, "docs")}`]);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(JSON.parse(result.stdout).outcome, "restart-not-clean");
    assert.equal(git(root, ["rev-parse", "HEAD"]), oldTip);
    // Master's docs/SHOP_ORDERING.md and docs/DEPENDENCY_GATE.md must not stay staged over the old tip.
    assert.equal(git(root, ["status", "--porcelain"]), "");
  });
});

test("a checked-out branch other than the issue's own is refused before anything is restored", async () => {
  await withDatedRepo((root) => {
    const { master } = makeScenario(root);
    git(root, ["checkout", "-q", "master"]);
    const onMaster = runRestart(root);
    assert.equal(onMaster.status, 2);
    assert.match(onMaster.stderr, WRONG_BRANCH);
    assert.equal(git(root, ["rev-parse", "HEAD"]), master);
    // Issue 6450's branch also starts with codex/645, so only the full codex/645- prefix tells the two apart.
    git(root, ["checkout", "-q", "-b", "codex/6450-other-work"]);
    const onOtherIssue = runRestart(root);
    assert.equal(onOtherIssue.status, 2);
    assert.match(onOtherIssue.stderr, WRONG_BRANCH);
    assert.equal(git(root, ["rev-parse", "HEAD"]), master);
    assert.equal(git(root, ["status", "--porcelain"]), "");
  });
});

test("the restart commit carries the title, then the attribution line the caller passes", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    const result = runRestart(root, [`--attribution=${TRAILER}`]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(git(root, ["log", "-1", "--format=%B"]), `${TITLE}\n\n${TRAILER}`);
  });
});

test("with no attribution line the commit message is the title alone", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    assert.equal(runRestart(root).status, 0);
    assert.equal(git(root, ["log", "-1", "--format=%B"]), TITLE);
  });
});

test("a tree with a pending change is refused before anything is restored", async () => {
  await withDatedRepo((root) => {
    const { oldTip } = makeScenario(root);
    writeFileSync(path.join(root, "src", "old-design.txt"), "edited\n");
    const result = runRestart(root);
    assert.equal(result.status, 2);
    assert.match(result.stderr, NOT_CLEAN);
    assert.equal(git(root, ["rev-parse", "HEAD"]), oldTip);
    assert.equal(git(root, ["status", "--porcelain"]), "M src/old-design.txt");
  });
});

test("a detached HEAD is refused", async () => {
  await withDatedRepo((root) => {
    const { oldTip } = makeScenario(root);
    git(root, ["checkout", "-q", "--detach"]);
    const result = runRestart(root);
    assert.equal(result.status, 2);
    assert.match(result.stderr, DETACHED);
    assert.equal(git(root, ["rev-parse", "HEAD"]), oldTip);
  });
});

test("a default branch that origin lacks is a failed git call", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    const result = runRestart(root, ["--default=trunk"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, NO_TRUNK);
  });
});

test("missing, malformed or unknown options are usage errors", async () => {
  await withDatedRepo((root) => {
    makeScenario(root);
    const missingIssue = runCli([`--root=${root}`, "--default=master"]);
    assert.equal(missingIssue.status, 2);
    assert.match(missingIssue.stderr, NO_ISSUE);
    assert.match(runRestart(root, ["--issue=abc"]).stderr, BAD_ISSUE);
    assert.match(runRestart(root, ["--force"]).stderr, UNKNOWN_OPTION);
    assert.match(runCli(["restart"]).stderr, BARE_WORD);
  });
});

test("a bare --attribution flag is a usage error, not a message line that reads true", async () => {
  await withDatedRepo((root) => {
    const { oldTip } = makeScenario(root);
    const result = runRestart(root, ["--attribution"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, BARE_ATTRIBUTION);
    assert.equal(git(root, ["rev-parse", "HEAD"]), oldTip);
  });
});
