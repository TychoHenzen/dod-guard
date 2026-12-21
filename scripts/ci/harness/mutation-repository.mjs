// A throwaway repository that micro-mutations.mjs and mutation-queue.mjs run in,
// with fakes standing in for the package build and for Stryker.
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const executable = 0o755;
const npmVariable = /^npm_/i;
export const pkg = "packages/code-explorer";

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

function fakePackage(root) {
  write(root, "package.json", JSON.stringify({ private: true, workspaces: ["packages/*"] }));
  const scripts = {
    build: 'node -e ""',
    "build:test": "node ../../touch.mjs dist-test/src/focus.js",
    "prepare:test": "node ../../touch.mjs dist-test/prepared",
  };
  write(root, `${pkg}/package.json`, JSON.stringify({ name: "code-explorer", version: "1.0.0", scripts }));
  // Neither a declaration file nor a test helper has a compiled copy to mutate.
  const sources = ["src/focus.ts", "src/browser/client.ts", "src/focus.d.ts"];
  for (const file of [...sources, "tests/src/helper.ts", "tests/src/focus.test.ts"]) {
    write(root, `${pkg}/${file}`, "export {};\n");
  }
}

function fakeTools(root) {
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
}

// An inherited npm_config_local_prefix would point the child npm at this repository.
function isolatedEnvironment() {
  const entries = Object.entries(process.env).filter(([name]) => !npmVariable.test(name));
  return { ...Object.fromEntries(entries), npm_config_offline: "true" };
}

export function run(root, script, ...args) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: root,
    env: isolatedEnvironment(),
    encoding: "utf-8",
    stdio: "pipe",
  });
}

/** A fresh fake repository after one `micro-mutations.mjs --all` run, removed when `t` ends. */
export function mutatedRepository(t) {
  const root = mkdtempSync(path.join(tmpdir(), "micro-mutations-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  fakePackage(root);
  fakeTools(root);
  execFileSync("git", ["init", "--quiet"], { cwd: root, stdio: "pipe" });
  execFileSync("git", ["add", "packages"], { cwd: root, stdio: "pipe" });
  run(root, "scripts/micro-mutations.mjs", "--all");
  return root;
}
