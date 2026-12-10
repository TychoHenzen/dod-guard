import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check, report, runScript, withCheckout, write } from "./harness/biome-checkout.mjs";

const IGNORED_COPIES = [".stryker-tmp/sandbox", ".skill-migrate/sandbox"];
const WARNING_SOURCE = "packages/fossil/src/probe.mjs";
const ERROR_SOURCE = "packages/fossil/src/error-probe.ts";
const BUILD_IMPORTER = "packages/code-explorer/scripts/reproduce-real-lsp.mjs";
const BUILD_OUTPUT = "packages/code-explorer/dist/semantic/probe.js";
// Sources that follow the repository's own conventions: `import test` from node:test, and
// TypeScript imports that name the .js file the build emits.
const CONVENTION_SOURCES = {
  "plugins/dod-guard/skills/review-pr/scripts/probe.test.mjs":
    'import assert from "node:assert/strict";\nimport test from "node:test";\n\n' +
    'test("probe", () => {\n  assert.equal(1, 1);\n});\n',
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

test("Git-ignored source copies leave the Biome warning count and the formatter step unchanged", () => {
  withCheckout((root) => {
    write(root, WARNING_SOURCE, "export var probe = 1;\n");
    const alone = check(root);
    assert.equal(alone.status, 0);
    assert.ok(alone.warnings > 0, "the probe must draw a warning");

    for (const copy of IGNORED_COPIES) {
      cpSync(join(root, "biome.json"), join(root, copy, "biome.json"), { recursive: true });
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
