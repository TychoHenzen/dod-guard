import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { npxCommand } from "./npm-command.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONTRACTS = ["docs/command-composition.md", "plugins/dod-guard/docs/command-composition.md"];
const PINNED = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).devDependencies["@biomejs/biome"];
const BIOME_LAUNCH = /^& npx (.*@biomejs\/biome\S*) check /mu;
const OTHER_VERSION = "0.0.0-probe";
const ANY_VERSION_OUTPUT = /Version:/;
const OUTER_NPM_SETTING = /^npm_(config|package|lifecycle)_/i;
const EXECUTABLE_MODE = 0o755;

function documentedLauncher(path) {
  const match = readFileSync(join(ROOT, path), "utf8").match(BIOME_LAUNCH);
  assert.ok(match, `${path} must show the Biome command`);
  return match[1].split(" ");
}

function write(root, relativePath, content) {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

// The bin shims npm would create, so a launcher that accepts this package visibly runs it.
function installOtherVersion(project) {
  const manifest = { name: "@biomejs/biome", version: OTHER_VERSION, bin: { biome: "bin/biome" } };
  write(project, "node_modules/@biomejs/biome/package.json", JSON.stringify(manifest));
  write(project, "node_modules/@biomejs/biome/bin/biome", `console.log("Version: ${OTHER_VERSION}");\n`);
  write(project, "node_modules/.bin/biome.cmd", '@node "%~dp0\\..\\@biomejs\\biome\\bin\\biome" %*\r\n');
  write(
    project,
    "node_modules/.bin/biome",
    '#!/bin/sh\nexec node "$(dirname "$0")/../@biomejs/biome/bin/biome" "$@"\n',
  );
  chmodSync(join(project, "node_modules/.bin/biome"), EXECUTABLE_MODE);
}

// An outer npm run exports its local prefix and cache, which would point npx back at this repository.
function isolatedEnv(scratch) {
  const inherited = Object.entries(process.env).filter(([key]) => !OUTER_NPM_SETTING.test(key));
  return Object.fromEntries([
    ...inherited,
    ["npm_config_cache", join(scratch, "cache")],
    ["npm_config_prefix", join(scratch, "prefix")],
    ["npm_config_offline", "true"],
    ["npm_config_update_notifier", "false"],
  ]);
}

function launch(launcher, cwd, scratch) {
  const { command, args, shell } = npxCommand([...launcher, "--version"]);
  const result = spawnSync(command, args, { cwd, env: isolatedEnv(scratch), encoding: "utf8", shell });
  assert.equal(result.error, undefined, `npx failed to start: ${result.error?.message}`);
  return result;
}

test("both contracts launch Biome at the version package.json pins without installing", () => {
  for (const path of CONTRACTS) {
    assert.deepEqual(documentedLauncher(path), ["--yes=false", `@biomejs/biome@${PINNED}`], path);
  }
});

test("the documented Biome launcher stops unless the pinned version is installed", () => {
  const launcher = documentedLauncher(CONTRACTS[0]);
  const scratch = mkdtempSync(join(tmpdir(), "pinned-biome-"));
  try {
    for (const [label, prepare] of [
      ["no-node-modules", () => undefined],
      ["other-version", installOtherVersion],
    ]) {
      const project = join(scratch, label);
      write(project, "package.json", JSON.stringify({ name: "probe", private: true }));
      prepare(project);
      const result = launch(launcher, project, scratch);
      assert.notEqual(result.status, 0, `${label}: npx exited 0 with ${result.stdout}`);
      assert.doesNotMatch(result.stdout, ANY_VERSION_OUTPUT, `${label}: npx ran a Biome`);
    }

    const installed = launch(launcher, ROOT, scratch);
    assert.equal(installed.status, 0, installed.stderr);
    assert.ok(installed.stdout.includes(`Version: ${PINNED}`), `the installed Biome printed ${installed.stdout}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
