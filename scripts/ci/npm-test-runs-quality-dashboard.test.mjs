import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { npmCommand } from "./npm-command.mjs";

const repositoryRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const scripts = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8")).scripts;
const DASHBOARD = "test:quality-dashboard";
const FIXTURE_TEST = "fixture quality dashboard test";
const PASSED = new RegExp(`^ok \\d+ - ${FIXTURE_TEST}$`, "m");
const FAILED = new RegExp(`^not ok \\d+ - ${FIXTURE_TEST}$`, "m");
const SUITE_STEP = /npm run (\S+)/g;
const TEST_ENTRY = /node --test (\S+)/;

// The real suite takes many minutes, so the fixture keeps the real test, test:suite and
// dashboard scripts and stubs every other step test:suite runs. The steps come from
// test:suite itself, so a step added later is stubbed too.
function fixtureScripts() {
  const steps = [...scripts["test:suite"].matchAll(SUITE_STEP)].map((match) => match[1]);
  const stubbed = steps.filter((name) => name !== "test" && name !== DASHBOARD);
  return {
    ...Object.fromEntries(stubbed.map((name) => [name, 'node -e ""'])),
    test: scripts.test,
    "test:suite": scripts["test:suite"],
    [DASHBOARD]: scripts[DASHBOARD],
  };
}

function writeFixture(root) {
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ name: "suite-fixture", private: true, workspaces: ["packages/*"], scripts: fixtureScripts() }),
  );
  mkdirSync(join(root, "packages", "stub"), { recursive: true });
  writeFileSync(
    join(root, "packages", "stub", "package.json"),
    JSON.stringify({ name: "stub", private: true, scripts: { test: 'node -e ""' } }),
  );
  mkdirSync(join(root, "scripts", "ci"), { recursive: true });
  for (const name of ["run-with-temp-root.mjs", "npm-command.mjs"]) {
    copyFileSync(join(repositoryRoot, "scripts", "ci", name), join(root, "scripts", "ci", name));
  }
  const entry = TEST_ENTRY.exec(scripts[DASHBOARD])?.[1];
  assert.ok(entry, `${DASHBOARD} must run node --test on the dashboard test entry`);
  mkdirSync(join(root, dirname(entry)), { recursive: true });
  writeFileSync(
    join(root, entry),
    `import assert from "node:assert/strict";
import test from "node:test";

test(${JSON.stringify(FIXTURE_TEST)}, () => {
  assert.notEqual(process.env.DASHBOARD_FIXTURE_FAILS, "1");
});
`,
  );
}

function runNpmTest(dashboardFails) {
  const root = mkdtempSync(join(tmpdir(), "suite-dashboard-"));
  try {
    writeFixture(root);
    const env = { ...process.env, DASHBOARD_FIXTURE_FAILS: dashboardFails };
    // A node:test parent marks its children; the fixture's own node --test must report on its own.
    delete env.NODE_TEST_CONTEXT;
    const { command, args, shell } = npmCommand(["test"]);
    const run = spawnSync(command, args, { cwd: root, encoding: "utf8", env, shell });
    assert.equal(run.error, undefined);
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("npm test runs the quality dashboard tests and passes when they pass", () => {
  const run = runNpmTest("0");
  assert.equal(run.status, 0, run.output);
  assert.match(run.output, PASSED);
});

test("a failing quality dashboard test makes npm test exit non-zero", () => {
  const run = runNpmTest("1");
  assert.notEqual(run.status, 0, run.output);
  assert.match(run.output, FAILED);
});
