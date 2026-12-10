import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BIOME_CLI = join(ROOT, "node_modules", "@biomejs", "biome", "bin", "biome");
const SCRIPTS = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts;
const CHECKOUT_CONFIG = ["biome.json", ".gitignore", "packages/code-explorer/.gitignore"];
const IGNORED_COPIES = [".stryker-tmp/sandbox", ".skill-migrate/sandbox"];
const WARNING_SOURCE = "packages/fossil/src/probe.mjs";
const ERROR_SOURCE = "packages/fossil/src/error-probe.ts";
const BUILD_IMPORTER = "packages/code-explorer/scripts/reproduce-real-lsp.mjs";
const BUILD_OUTPUT = "packages/code-explorer/dist/semantic/probe.js";
// Sources that follow the repository's own conventions: `import test` from node:test, and
// TypeScript imports that name the .js file the build emits.
const CONVENTION_SOURCES = {
  "plugins/dod-guard/skills/review-pr/scripts/probe.test.mjs":
    'import assert from "node:assert/strict";\nimport test from "node:test";\n\ntest("probe", () => {\n  assert.equal(1, 1);\n});\n',
  "packages/code-explorer/src/browser/probe-source.ts": "export type ProbeSource = { id: string };\n",
  "packages/code-explorer/src/browser/probe-focus.ts":
    'import type { ProbeSource } from "./probe-source.js";\n\nexport type ProbeFocus = { source: ProbeSource };\n',
};
// Relative imports with no extension, which the import-extension rule must still flag.
const EXTENSIONLESS_SOURCES = {
  "plugins/dod-guard/lib/probe-extensionless.mjs": 'export { probe } from "./probe-target";\n',
  "plugins/dod-guard/lib/probe-target.mjs": "export const probe = 1;\n",
  "packages/code-explorer/src/browser/probe-extensionless.ts": 'export type { ProbeSource } from "./probe-source";\n',
};
const CONVENTION_RULE = /useConsistentTestIt|useImportExtensions/;
const BACKSLASH = /\\/g;

function write(root, relativePath, content) {
  const target = join(root, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function withCheckout(body) {
  const root = mkdtempSync(join(tmpdir(), "biome-file-set-"));
  try {
    for (const file of CHECKOUT_CONFIG) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(join(ROOT, file), join(root, file));
    }
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Runs the package.json script's own arguments, so the test judges what a maintainer runs.
function runScript(root, name, extraArgs = []) {
  const [tool, ...args] = SCRIPTS[name].split(" ");
  assert.equal(tool, "biome", `the ${name} script must start Biome directly`);
  const result = spawnSync(process.execPath, [BIOME_CLI, ...args, ...extraArgs], { cwd: root, encoding: "utf8" });
  assert.equal(result.error, undefined, `${name} failed to start: ${result.error?.message}`);
  return result;
}

function report(root) {
  const result = runScript(root, "biome:check", ["--reporter=json", "--max-diagnostics=none"]);
  return { status: result.status, ...JSON.parse(result.stdout) };
}

function check(root) {
  const { status, summary } = report(root);
  return { status, warnings: summary.warnings, errors: summary.errors };
}

test("Git-ignored source copies leave the Biome warning count and the formatter step unchanged", () => {
  withCheckout((root) => {
    write(root, WARNING_SOURCE, "export var probe = 1;\n");
    const alone = check(root);
    assert.equal(alone.status, 0);
    assert.ok(alone.warnings > 0, "the probe must draw a warning");

    for (const copy of IGNORED_COPIES) {
      cpSync(join(ROOT, "biome.json"), join(root, copy, "biome.json"), { recursive: true });
      write(root, `${copy}/${WARNING_SOURCE}`, "export var probe = 1;\n");
      write(root, `${copy}/packages/fossil/src/broken.ts`, "export const = ;\n");
    }

    assert.deepEqual(check(root), alone);
    const format = runScript(root, "biome:format");
    assert.equal(format.status, 0, `${format.stdout}${format.stderr}`);
  });
});

test("build output leaves the Biome warning count unchanged", () => {
  withCheckout((root) => {
    write(root, BUILD_IMPORTER, 'import { probe } from "../dist/semantic/probe.js";\n\nexport const run = probe;\n');
    const unbuilt = check(root);
    write(root, BUILD_OUTPUT, "export const probe = 1;\n");
    assert.deepEqual(check(root), unbuilt);
  });
});

test("the Biome check script fails on an error-level diagnostic and passes on warnings alone", () => {
  withCheckout((root) => {
    write(root, WARNING_SOURCE, "export var probe = 1;\n");
    assert.equal(check(root).status, 0);

    write(root, ERROR_SOURCE, "let probe = 1;\nexport const copy = probe;\n");
    const failing = check(root);
    assert.notEqual(failing.status, 0);
    assert.ok(failing.errors > 0, "the probe must draw an error");
  });
});

test("the Biome check flags only an extensionless import among sources that follow the conventions", () => {
  withCheckout((root) => {
    const sources = { ...CONVENTION_SOURCES, ...EXTENSIONLESS_SOURCES };
    for (const [path, content] of Object.entries(sources)) {
      write(root, path, content);
    }

    const { status, summary, diagnostics } = report(root);
    assert.equal(status, 0);
    // Biome checks biome.json beside the sources.
    assert.equal(summary.unchanged, Object.keys(sources).length + 1, "every probe must be checked");
    const flagged = diagnostics
      .filter(({ category }) => CONVENTION_RULE.test(category))
      .map(({ category, location }) => `${category} ${location.path.replace(BACKSLASH, "/")}`)
      .sort();
    assert.deepEqual(flagged, [
      "lint/correctness/useImportExtensions packages/code-explorer/src/browser/probe-extensionless.ts",
      "lint/correctness/useImportExtensions plugins/dod-guard/lib/probe-extensionless.mjs",
    ]);
  });
});
