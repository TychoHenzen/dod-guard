// biome-ignore-all lint/correctness/noNodejsModules: node:test is the harness and the fixture checkout lives on disk
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { searchPlans, searchPlansIn } from "./step-plan-search.mjs";

const FILES = {
  "lib/a.mjs": "alpha\n",
  "lib/b.mjs": "beta alpha\n",
  "other/d.mjs": "alpha\n",
  "node_modules/x/c.mjs": "alpha\n",
  "dist/bundle.js": "alpha\n",
  ".git/HEAD": "alpha\n",
  ".quality/report.json": "alpha\n",
  "coverage/lcov.info": "alpha\n",
};

async function withCheckout(use) {
  const root = await mkdtemp(path.join(tmpdir(), "step-plan-search-"));
  try {
    await Promise.all(
      Object.entries(FILES).map(async ([name, text]) => {
        await mkdir(path.dirname(path.join(root, name)), { recursive: true });
        await writeFile(path.join(root, name), text);
      }),
    );
    return await use(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const resultOf = (root, pattern, scope) => {
  const plan = { task: "T1", files: [], errors: [], proxies: [{ pattern, scope }] };
  return searchPlans([plan], root)[0].proxies[0].result;
};

test("searches a directory scope by line anchored pattern", () =>
  withCheckout((root) => {
    assert.deepEqual(resultOf(root, "^alpha", "lib"), { searched: 2, hits: ["lib/a.mjs"], problems: [] });
    assert.deepEqual(resultOf(root, "alpha", "lib"), {
      searched: 2,
      hits: ["lib/a.mjs", "lib/b.mjs"],
      problems: [],
    });
  }));

test("skips installed, generated, and report directories when the scope is the whole checkout", () =>
  withCheckout((root) => {
    assert.deepEqual(resultOf(root, "alpha", "."), {
      searched: 3,
      hits: ["lib/a.mjs", "lib/b.mjs", "other/d.mjs"],
      problems: [],
    });
  }));

test("searches a single file scope and reports zero files for a missing scope", () =>
  withCheckout((root) => {
    assert.deepEqual(resultOf(root, "beta", "lib/b.mjs"), { searched: 1, hits: ["lib/b.mjs"], problems: [] });
    assert.deepEqual(resultOf(root, "alpha", "missing"), { searched: 0, hits: [], problems: [] });
  }));

test("searchPlansIn reads through the tree it is given and reports a file the tree cannot read", () => {
  const files = { "x/a.txt": "alpha\n", "x/b.txt": "alpha\n", "x/c.txt": "beta\n" };
  const tree = {
    filesUnder: (scope) => ({
      scope,
      files: Object.keys(files),
      problems: ["x/d.txt is a symlink and was not searched"],
    }),
    read: (file) => {
      if (file === "x/b.txt") {
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      }
      return files[file];
    },
  };
  const plan = { task: "T1", files: [], errors: [], proxies: [{ pattern: "alpha", scope: "x" }] };

  assert.deepEqual(searchPlansIn([plan], tree)[0].proxies[0].result, {
    searched: 3,
    hits: ["x/a.txt"],
    problems: ["x/d.txt is a symlink and was not searched", "cannot read x/b.txt: EACCES"],
  });
});
