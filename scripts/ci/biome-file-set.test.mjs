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

function check(root) {
  const result = runScript(root, "biome:check", ["--reporter=json", "--max-diagnostics=none"]);
  const { summary } = JSON.parse(result.stdout);
  return { status: result.status, warnings: summary.warnings, errors: summary.errors };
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
