// package.json overrides minimatch past the ranges that c8's test-exclude and Stryker declare. CI runs c8 only as a
// report-only coverage diagnostic and never runs Stryker, so only these tests fail when either selects other files.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readJson(file) {
  return JSON.parse(readFileSync(path.join(repositoryRoot, file), "utf8"));
}

test("c8 instruments fossil's sources and none of its test files", () => {
  const fossil = path.join(repositoryRoot, "packages/fossil");
  const { coverage } = readJson("packages/fossil/package.json").scripts;
  const patterns = (flag) => [...coverage.matchAll(new RegExp(`--${flag}="([^"]+)"`, "g"))].map((match) => match[1]);
  const TestExclude = createRequire(path.join(repositoryRoot, "node_modules/c8/package.json"))("test-exclude");
  const selector = new TestExclude({ cwd: fossil, include: patterns("include"), exclude: patterns("exclude") });
  const selected = [
    "dist-test/src/index.js",
    "dist-test/src/nested/deep.js",
    "dist-test/src/index.test.js",
    "dist-test/tests/index.test.js",
    // No exclude pattern covers these two, so they stay out only while the include pattern still applies.
    "dist-test/tests/helper.js",
    "dist/index.js",
    "../knowledge-base/dist-test/src/index.js",
  ].filter((file) => selector.shouldInstrument(path.join(fossil, file)));

  assert.deepEqual(selected, ["dist-test/src/index.js", "dist-test/src/nested/deep.js"]);
});

// ASSUMPTION: Stryker keeps its project reader at this internal path. Its public entry has to load first, because
// importing the reader on its own throws from an import cycle.
async function loadProjectReader() {
  const entry = import.meta.resolve("@stryker-mutator/core");
  await import(entry);
  return (await import(new URL("./fs/project-reader.js", entry).href)).ProjectReader;
}

async function filesStrykerSelects(directory, { mutate, tempDirName }) {
  const ProjectReader = await loadProjectReader();
  const previous = process.cwd();
  // The reader crawls the current directory.
  process.chdir(directory);
  try {
    // A logger that drops every message and reports every level as disabled.
    const log = new Proxy({}, { get: () => () => false });
    const reader = new ProjectReader(fs, log, {
      mutate,
      tempDirName,
      ignorePatterns: [],
      htmlReporter: { fileName: "reports/mutation/mutation.html" },
      jsonReporter: { fileName: "reports/mutation/mutation.json" },
      incrementalFile: "reports/stryker-incremental.json",
    });
    const project = await reader.read();
    const relative = (files) =>
      [...files.keys()].map((file) => path.relative(process.cwd(), file).replaceAll("\\", "/")).sort();
    return { read: relative(project.files), mutated: relative(project.filesToMutate) };
  } finally {
    process.chdir(previous);
  }
}

function writeModules(root, files) {
  for (const file of files) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), "export {};\n");
  }
}

test("Stryker mutates the configured sources and skips the negated and ignored ones", async () => {
  const config = readJson("stryker.config.json");
  const fixture = mkdtempSync(path.join(tmpdir(), "stryker-selection-"));
  try {
    writeModules(fixture, [
      "packages/code-explorer/dist-test/src/browser/app.js",
      "packages/code-explorer/dist-test/src/browser/client.js",
      "packages/fossil/dist-test/src/nested/deep.js",
      "packages/fossil/dist-test/src/node_modules/dependency.js",
      "packages/fossil/dist-test/tests/index.test.js",
      `${config.tempDirName}/packages/fossil/dist-test/src/copy.js`,
    ]);

    const { read, mutated } = await filesStrykerSelects(fixture, config);

    // The mutate pattern rejects the temp directory's copy by itself, so only the read list shows the ignore rule.
    assert.deepEqual(read, [
      "packages/code-explorer/dist-test/src/browser/app.js",
      "packages/code-explorer/dist-test/src/browser/client.js",
      "packages/fossil/dist-test/src/nested/deep.js",
      "packages/fossil/dist-test/tests/index.test.js",
    ]);
    assert.deepEqual(mutated, [
      "packages/code-explorer/dist-test/src/browser/app.js",
      "packages/fossil/dist-test/src/nested/deep.js",
    ]);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
