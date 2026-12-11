import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const BIOME_CLI = join(ROOT, "node_modules", "@biomejs", "biome", "bin", "biome");
const SCRIPTS = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts;
const IGNORE_FILES = [".gitignore", "packages/code-explorer/.gitignore"];

// Every tracked Biome config, nested ones included, because a nested config changes how
// Biome reads the root's includes for every file below it.
function biomeConfigs() {
  const listed = spawnSync("git", ["ls-files", "--", "biome.json", "biome.jsonc", "**/biome.json", "**/biome.jsonc"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  return listed.stdout.split("\n").filter(Boolean);
}

export function write(root, relativePath, content) {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

// A scratch checkout that holds only the configuration deciding which files Biome checks and how.
export function withCheckout(body) {
  const root = mkdtempSync(join(tmpdir(), "biome-file-set-"));
  try {
    for (const file of [...biomeConfigs(), ...IGNORE_FILES]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(join(ROOT, file), join(root, file));
    }
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Runs the package.json script's own arguments, so the test judges what a maintainer runs.
export function runScript(root, name, extraArgs = []) {
  const [tool, ...args] = SCRIPTS[name].split(" ");
  assert.equal(tool, "biome", `the ${name} script must start Biome directly`);
  const result = spawnSync(process.execPath, [BIOME_CLI, ...args, ...extraArgs], { cwd: root, encoding: "utf8" });
  assert.equal(result.error, undefined, `${name} failed to start: ${result.error?.message}`);
  return result;
}

export function report(root) {
  const result = runScript(root, "biome:check", ["--reporter=json", "--max-diagnostics=none"]);
  return { status: result.status, ...JSON.parse(result.stdout) };
}

export function check(root) {
  const { status, summary } = report(root);
  return { status, warnings: summary.warnings, errors: summary.errors };
}
