import assert from "node:assert/strict";
import { test } from "node:test";
import { report, withCheckout, write } from "./harness/biome-checkout.mjs";

// The `var` draws noVar in every file Biome lints, so a probe without that warning was not linted,
// even when a formatter or assist diagnostic shows Biome read it.
const NODE_IMPORT = 'import { readFileSync } from "node:fs";\n\nexport var read = readFileSync;\n';
// One file from each place where Node code lives. browser-server is the Node side of
// code-explorer's browser view, so it sits next to browser code without being browser code.
const NODE_SOURCES = [
  "packages/code-explorer/scripts/build-browser.mjs",
  "packages/code-explorer/src/browser-server/probe.ts",
  "packages/code-explorer/tests/semantic-tests/probe.test.ts",
  "packages/fossil/tests/probe.test.ts",
  "packages/quality-guard/src/probe.ts",
  "plugins/dod-guard/lib/probe.mjs",
  "plugins/dod-guard/skills/complete-pr/scripts/probe.test.mjs",
  "scripts/build/probe.mjs",
  "scripts/ci/probe.test.mjs",
  "tools/openspec-dashboard/lib/probe.mjs",
  "tools/openspec-dashboard/test/probe.test.mjs",
];
const BROWSER_SOURCES = [
  "packages/code-explorer/src/browser/probe.ts",
  "packages/code-explorer/src/browser/view/probe.ts",
  "tools/openspec-dashboard/public/probe.js",
  "tools/openspec-dashboard/public/probe.mjs",
];
const NODE_MODULES_RULE = "lint/correctness/noNodejsModules";
const NO_VAR_RULE = "lint/suspicious/noVar";
const BACKSLASH = /\\/g;

test("Biome warns on a Node import only in browser code, and the warning does not fail the check", () => {
  withCheckout((root) => {
    for (const path of [...NODE_SOURCES, ...BROWSER_SOURCES]) {
      write(root, path, NODE_IMPORT);
    }
    const { status, diagnostics } = report(root);
    const filesWith = (rule) =>
      [
        ...new Set(
          diagnostics
            .filter(({ category }) => category === rule)
            .map(({ location }) => location.path.replace(BACKSLASH, "/")),
        ),
      ].sort();

    assert.deepEqual(
      filesWith(NO_VAR_RULE),
      [...NODE_SOURCES, ...BROWSER_SOURCES].sort(),
      "Biome must lint every probe",
    );
    assert.deepEqual(filesWith(NODE_MODULES_RULE), [...BROWSER_SOURCES].sort());
    assert.equal(status, 0, "a noNodejsModules warning must not fail biome:check");
  });
});
