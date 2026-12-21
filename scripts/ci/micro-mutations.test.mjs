import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pkg = "packages/code-explorer";
const executable = 0o755;
const npmVariable = /^npm_/i;

// Writes the file named by its first argument, standing in for a build step.
// Its map sends compiled line 1 to source line 3. Compiled line 2 starts on
// source line 8, and from column 6 on it holds source line 9.
const touch = `
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("dist-test/src", { recursive: true });
writeFileSync(process.argv[2], "export {};\\n");
writeFileSync(process.argv[2] + ".map", JSON.stringify({ mappings: "AAEA;AAKA,KACA" }));
`;

// Records what it was asked to mutate and test, reports one survivor at column 7
// of compiled line 2, then prints Stryker's table.
const stryker = `
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const survivor = { status: "Survived", location: { start: { line: 2, column: 7 } } };
mkdirSync("reports/mutation", { recursive: true });
writeFileSync("reports/mutation/mutation.json", JSON.stringify({
  files: { "${pkg}/dist-test/src/focus.js": { mutants: [survivor] } },
}));
const args = process.argv.slice(2);
writeFileSync("stryker-call.json", JSON.stringify({
  mutate: args[args.indexOf("--mutate") + 1],
  testFiles: JSON.parse(readFileSync(args[1], "utf-8")).tap.testFiles,
  prepared: existsSync("${pkg}/dist-test/prepared"),
}));
console.log("File      | # killed | # timeout | # survived | # no cov |");
console.log("All files |        1 |         0 |          1 |        0 |");
`;

function write(root, file, content) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function fakeRepository(root) {
  write(root, "package.json", JSON.stringify({ private: true, workspaces: ["packages/*"] }));
  write(
    root,
    `${pkg}/package.json`,
    JSON.stringify({
      name: "code-explorer",
      version: "1.0.0",
      scripts: {
        build: 'node -e ""',
        "build:test": "node ../../touch.mjs dist-test/src/focus.js",
        "prepare:test": "node ../../touch.mjs dist-test/prepared",
      },
    }),
  );
  write(root, `${pkg}/src/focus.ts`, "export {};\n");
  write(root, `${pkg}/src/browser/client.ts`, "export {};\n");
  // Neither a declaration file nor a test helper has a compiled copy to mutate.
  write(root, `${pkg}/src/focus.d.ts`, "export {};\n");
  write(root, `${pkg}/tests/src/helper.ts`, "export {};\n");
  write(root, `${pkg}/tests/src/focus.test.ts`, "export {};\n");
  write(root, "touch.mjs", touch);
  write(root, "stryker.mjs", stryker);
  write(root, "node_modules/.bin/stryker", '#!/bin/sh\nexec node stryker.mjs "$@"\n');
  chmodSync(path.join(root, "node_modules/.bin/stryker"), executable);
  write(root, "node_modules/.bin/stryker.cmd", "@node stryker.mjs %*\r\n");
  const scripts = ["scripts/micro-mutations.mjs", "scripts/mutation-queue.mjs"];
  for (const file of ["stryker.config.json", ...scripts]) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    copyFileSync(path.join(repositoryRoot, file), path.join(root, file));
  }
  execFileSync("git", ["init", "--quiet"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["add", "packages"], { cwd: root, stdio: "pipe" });
}

// An inherited npm_config_local_prefix would point the child npm at this repository.
function isolatedEnvironment() {
  const entries = Object.entries(process.env).filter(([name]) => !npmVariable.test(name));
  return { ...Object.fromEntries(entries), npm_config_offline: "true" };
}

function run(root, script, ...args) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: root,
    env: isolatedEnvironment(),
    encoding: "utf-8",
    stdio: "pipe",
  });
}

function mutatedRepository(t) {
  const root = mkdtempSync(path.join(tmpdir(), "micro-mutations-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  fakeRepository(root);
  run(root, "scripts/micro-mutations.mjs", "--all");
  return root;
}

test("micro-mutations mutates the compiled copy that the package tests import", (t) => {
  const root = mutatedRepository(t);

  const call = JSON.parse(readFileSync(path.join(root, "stryker-call.json"), "utf-8"));
  assert.deepEqual(call, {
    mutate: `${pkg}/dist-test/src/focus.js`,
    testFiles: [`${pkg}/dist-test/tests/**/*.test.js`],
    prepared: true,
  });
  // The browser bundle's source is left out because the config excludes its copy.
  const state = JSON.parse(readFileSync(path.join(root, ".data/micro-mutations/state.json"), "utf-8"));
  assert.deepEqual(Object.keys(state.files), [`${pkg}/src/focus.ts`]);
  assert.equal(state.files[`${pkg}/src/focus.ts`].last_result.status, "ok");
});

test("mutation-queue names a survivor's source line and the file's test", (t) => {
  const root = mutatedRepository(t);

  const table = run(root, "scripts/mutation-queue.mjs");

  assert.match(table, /lines: 9 \(1\)/);
  assert.match(table, /test: packages\/code-explorer\/tests\/src\/focus\.test\.ts/);
  assert.doesNotMatch(table, /NO TEST FILE|STALE/);
});
