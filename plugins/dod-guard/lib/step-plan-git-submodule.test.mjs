// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the fixture repository lives on disk
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import it from "node:test";
import { commitAt, commitIndex, git, withDatedRepo } from "./harness/dated-repo.mjs";
import { overCheckout, overRef } from "./harness/proxy-results.mjs";

const D1 = "2026-01-01T00:00:00Z";
const D2 = "2026-01-02T00:00:00Z";
const D3 = "2026-01-03T00:00:00Z";
const SCOPES = [
  ".",
  "vendor",
  "vendor/lib",
  "vendor/lib/",
  "vendor/lib/src",
  "vendor/lib/src/e.mjs",
  "vendor/lib/deep",
  "vendor/lib/deep/g.mjs",
  "vendor/lib/node_modules",
  "vendor/lib/missing",
];

// A repository inside the fixture, which the next commit of the repository around it records as a submodule.
function nested(root, folder, files) {
  const dir = path.join(root, folder);
  mkdirSync(dir, { recursive: true });
  git(dir, ["init", "-q", "-b", "main"]);
  commitAt(dir, D1, files);
  return dir;
}

// vendor/lib is a submodule, and vendor/lib/deep is a submodule of it.
function commitSubmodules(root) {
  const lib = nested(root, "vendor/lib", { "src/e.mjs": "alpha\n", "node_modules/y/f.mjs": "alpha\n" });
  nested(root, "vendor/lib/deep", { "g.mjs": "alpha\n" });
  commitAt(lib, D2, {});
  commitAt(root, D2, { "lib/a.mjs": "alpha\n" });
  return lib;
}

it("reads the same files as the checkout for every scope at or around a submodule", () =>
  withDatedRepo((root) => {
    commitSubmodules(root);

    for (const scope of SCOPES) {
      assert.deepEqual(overRef(root, scope), overCheckout(root, scope), scope);
    }
    assert.deepEqual(overRef(root, "."), {
      searched: 3,
      hits: ["lib/a.mjs", "vendor/lib/deep/g.mjs", "vendor/lib/src/e.mjs"],
      problems: [],
    });
  }));

it("reads a submodule at the commit the ref records, not the one it has checked out", () =>
  withDatedRepo((root) => {
    const lib = commitSubmodules(root);
    commitAt(lib, D3, { "src/e.mjs": "gone\n" });

    assert.deepEqual(overRef(root, "vendor/lib/src"), { searched: 1, hits: ["vendor/lib/src/e.mjs"], problems: [] });
  }));

it("reports a submodule whose recorded commit is not in the checkout", () =>
  withDatedRepo((root) => {
    commitSubmodules(root);
    const absent = "1".repeat(40);
    git(root, ["update-index", "--add", "--cacheinfo", `160000,${absent},vendor/gone`]);
    commitIndex(root, D3);
    const problem = `submodule vendor/gone was not searched: commit ${absent} is not in the checkout`;
    const unsearched = { searched: 0, hits: [], problems: [problem] };

    // First with no folder at all, then with the empty folder of a submodule that was never initialized.
    assert.deepEqual(overRef(root, "vendor/gone"), unsearched);
    mkdirSync(path.join(root, "vendor/gone"));
    assert.deepEqual(overRef(root, "vendor/gone/src"), unsearched);

    const wide = overRef(root, ".");

    assert.equal(wide.searched, 3);
    assert.deepEqual(wide.problems, [problem]);
    assert.deepEqual(overRef(root, "lib").problems, []);
  }));
