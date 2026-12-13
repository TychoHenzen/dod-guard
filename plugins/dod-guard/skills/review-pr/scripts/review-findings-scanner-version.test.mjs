import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NEEDED_SCANNER_VERSION } from "./lib/scanner-version.mjs";

const SCRIPT = fileURLToPath(new URL("review-findings.mjs", import.meta.url));
// The repository's own quality-guard stands in for the installed plugin, so
// only the version in the plugin list decides whether the review accepts it.
const QUALITY_GUARD = fileURLToPath(new URL("../../../../../packages/quality-guard", import.meta.url));
const SHA_LENGTH = 40;
const SHORT_FILE = "export const answer = 1;\n";
const GROWN_FILE = "export const answer = 1;\nexport const more = 2;\n";

// Helpers throw rather than assert, so every assertion sits in a test.
function succeeded(result, what) {
  if (result.status !== 0) {
    throw new Error(`${what} failed (${result.status}): ${result.stderr}`);
  }
  return result.stdout;
}

function git(cwd, args) {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });
  return succeeded(result, `git ${args[0]}`).trim();
}

// A repository with no .quality-guard.json and no line-width config: no
// settings of its own. Returns the merge base's SHA.
function plainRepository(repo) {
  mkdirSync(join(repo, "src"), { recursive: true });
  git(repo, ["init", "--quiet"]);
  writeFileSync(join(repo, "src", "a.mjs"), SHORT_FILE);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  writeFileSync(join(repo, "src", "a.mjs"), GROWN_FILE);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", "head"]);
  return base;
}

// Runs `scan` against a plugin list whose one quality-guard entry has
// `version`, and hands the result to `check` before the temp folder goes.
function scanWithInstalledVersion(version, check) {
  const dir = mkdtempSync(join(tmpdir(), "review-scanner-version-"));
  try {
    const repo = join(dir, "repo");
    mkdirSync(repo);
    const base = plainRepository(repo);
    const registry = join(dir, "plugins.json");
    const entry = { id: "quality-guard@dod-guard", enabled: true, installPath: QUALITY_GUARD, version };
    writeFileSync(registry, JSON.stringify([entry]));
    const out = join(dir, "scan.json");
    const args = [
      "scan",
      "--client=claude",
      `--registry=${registry}`,
      `--root=${repo}`,
      `--out=${out}`,
      `--base=${base}`,
    ];
    const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
    return check({ result, out });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("scan with quality-guard 0.8.8 installed stops before scanning and names both versions and the update", () => {
  scanWithInstalledVersion("0.8.8", ({ result, out }) => {
    assert.notEqual(result.status, 0);
    assert.ok(
      result.stderr.includes(
        `The installed quality-guard is 0.8.8, but the review needs ${NEEDED_SCANNER_VERSION} or later`,
      ),
      result.stderr,
    );
    assert.ok(result.stderr.includes("claude plugin update quality-guard@dod-guard"), result.stderr);
    assert.ok(!result.stderr.includes("unknown option"), result.stderr);
    assert.equal(existsSync(out), false, "no report file means the scanner never ran");
  });
});

test("scan on a machine with the newer scanner, in a repository with no settings of its own, completes", () => {
  scanWithInstalledVersion(NEEDED_SCANNER_VERSION, ({ result, out }) => {
    succeeded(result, "scan");
    const report = JSON.parse(readFileSync(out, "utf8"));
    assert.equal(report.baseline.base.length, SHA_LENGTH);
    assert.equal(typeof report.baseline.fresh, "number");
  });
});
