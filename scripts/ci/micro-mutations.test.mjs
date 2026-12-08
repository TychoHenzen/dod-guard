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
const touch = `
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("dist-test/src", { recursive: true });
writeFileSync(process.argv[2], "export {};\\n");
`;

// Records what it was asked to mutate and test, then prints Stryker's table.
const stryker = `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
writeFileSync("stryker-call.json", JSON.stringify({
  mutate: args[args.indexOf("--mutate") + 1],
  testFiles: JSON.parse(readFileSync(args[1], "utf-8")).tap.testFiles,
  prepared: existsSync("${pkg}/dist-test/prepared"),
}));
console.log("File      | # killed | # timeout | # survived | # no cov |");
console.log("All files |        2 |         0 |          0 |        0 |");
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
  write(root, "touch.mjs", touch);
  write(root, "stryker.mjs", stryker);
  write(root, "node_modules/.bin/stryker", '#!/bin/sh\nexec node stryker.mjs "$@"\n');
  chmodSync(path.join(root, "node_modules/.bin/stryker"), executable);
  write(root, "node_modules/.bin/stryker.cmd", "@node stryker.mjs %*\r\n");
  for (const file of ["stryker.config.json", "scripts/micro-mutations.mjs"]) {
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

test("micro-mutations mutates the compiled copy that the package tests import", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "micro-mutations-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  fakeRepository(root);

  execFileSync(process.execPath, ["scripts/micro-mutations.mjs", "--all"], {
    cwd: root,
    env: isolatedEnvironment(),
    stdio: "pipe",
  });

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
