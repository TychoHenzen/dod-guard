// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the fixture repository lives on disk
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import it from "node:test";
import { commitAt, commitIndex, git, withDatedRepo } from "./harness/dated-repo.mjs";
import { PROXY_FILES as FILES, overCheckout, overRef } from "./harness/proxy-results.mjs";
import { gitTree, lostSince } from "./step-plan-git.mjs";

const D1 = "2026-01-01T00:00:00Z";
const D2 = "2026-01-02T00:00:00Z";
const D3 = "2026-01-03T00:00:00Z";
const D4 = "2026-01-04T00:00:00Z";
const D5 = "2026-01-05T00:00:00Z";
const D6 = "2026-01-06T00:00:00Z";
const D7 = "2026-01-07T00:00:00Z";
const PLANNED = ["old/A.mjs", "new/A.mjs", "keep/B.mjs", "fresh/D.mjs", "doomed/C.mjs"];
const UNKNOWN_REF = /nope/u;

// biome-ignore lint/style/useNamingConvention: git defines these environment variable names.
const datedAt = (date) => ({ GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });

// One file moves on the third day and another is deleted on the fifth.
const commitMoves = (root) => {
  commitAt(root, D1, { "old/A.mjs": "a\n", "keep/B.mjs": "b\n", "doomed/C.mjs": "c\n" });
  commitAt(root, D3, { "old/A.mjs": null, "new/A.mjs": "a\n" });
  commitAt(root, D5, { "doomed/C.mjs": null });
};
const lostFromMain = (root, since, files) => lostSince({ root, ref: "main", since, files });

it("reads the same files as the checkout for every scope kind", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, FILES);

    for (const scope of [".", "lib", "lib/", "lib/a.mjs", "node_modules", "missing"]) {
      assert.deepEqual(overRef(root, scope), overCheckout(root, scope), scope);
    }
    assert.deepEqual(overRef(root, "."), {
      searched: 3,
      hits: ["lib/a.mjs", "lib/b.mjs", "other/d.mjs"],
      problems: [],
    });
  }));

it("reads the ref, not the working tree", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, FILES);
    writeFileSync(path.join(root, "lib/a.mjs"), "gone\n");
    writeFileSync(path.join(root, "lib/z.mjs"), "alpha\n");

    assert.deepEqual(overRef(root, "lib"), { searched: 2, hits: ["lib/a.mjs", "lib/b.mjs"], problems: [] });
    assert.deepEqual(overCheckout(root, "lib"), { searched: 3, hits: ["lib/b.mjs", "lib/z.mjs"], problems: [] });
  }));

it("reports a scope outside the repository and a symlink entry", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, FILES);

    assert.deepEqual(overRef(root, "../x"), {
      searched: 0,
      hits: [],
      problems: ["scope ../x resolves outside the checkout root"],
    });

    // Written straight into the index, because Windows may refuse to create a real symlink.
    const sha = git(root, ["hash-object", "-w", "lib/a.mjs"]);
    git(root, ["update-index", "--add", "--cacheinfo", `120000,${sha},lib/link`]);
    commitIndex(root, D2);
    const linked = overRef(root, "lib");

    assert.equal(linked.searched, 2);
    assert.deepEqual(linked.problems, ["lib/link is a symlink and was not searched"]);
  }));

it("commits every fixture file, whatever an ignore rule names", () =>
  withDatedRepo((root) => {
    mkdirSync(path.join(root, ".git/info"), { recursive: true });
    writeFileSync(path.join(root, ".git/info/exclude"), "node_modules/\ndist/\n.quality/\ncoverage/\n");
    commitAt(root, D1, FILES);

    assert.equal(git(root, ["ls-files"]).split("\n").length, Object.keys(FILES).length);
  }));

it("names the ref in the error for an unknown ref", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, FILES);

    assert.throws(() => gitTree(root, "nope"), UNKNOWN_REF);
  }));

it("lists the files a commit removed or moved since the plan", () =>
  withDatedRepo((root) => {
    commitMoves(root);

    assert.deepEqual(lostFromMain(root, D2, PLANNED), ["old/A.mjs", "doomed/C.mjs"]);
    assert.deepEqual(lostFromMain(root, D4, PLANNED), ["doomed/C.mjs"]);
    assert.deepEqual(lostFromMain(root, D6, PLANNED), []);
  }));

it("counts a branch on the day it was merged", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, { "keep/B.mjs": "b\n", "x.txt": "x\n" });
    git(root, ["checkout", "-q", "-b", "side"]);
    commitAt(root, D2, { "keep/B.mjs": null });
    git(root, ["checkout", "-q", "main"]);
    commitAt(root, D3, { "x.txt": "y\n" });
    git(root, ["merge", "--no-ff", "-q", "-m", "merge", "side"], datedAt(D5));

    // The removal commit is older than the plan, and the merge is newer.
    assert.deepEqual(lostFromMain(root, D4, ["keep/B.mjs"]), ["keep/B.mjs"]);
  }));

it("does not report a file that is back", () =>
  withDatedRepo((root) => {
    commitMoves(root);
    commitAt(root, D7, { "old/A.mjs": "a\n" });

    assert.deepEqual(lostFromMain(root, D2, PLANNED), ["doomed/C.mjs"]);
  }));

it("rejects an unknown ref and a date that is not one", () =>
  withDatedRepo((root) => {
    commitAt(root, D1, FILES);
    const files = ["lib/a.mjs"];

    assert.throws(() => lostSince({ root, ref: "nope", since: D1, files }), UNKNOWN_REF);
    assert.throws(() => lostFromMain(root, "soon", files), RangeError);
  }));
