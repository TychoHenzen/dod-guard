import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runScript, withCheckout, write } from "./harness/biome-checkout.mjs";

// 94 columns: within the root width of 120, over the test width of 80.
const WIDE = 'export const probe = ["alpha-alpha", "bravo-bravo", "charlie-charlie", "delta-delta", "echo"];\n';
const WRAPPED = [
  "export const probe = [",
  '  "alpha-alpha",',
  '  "bravo-bravo",',
  '  "charlie-charlie",',
  '  "delta-delta",',
  '  "echo",',
  "];",
  "",
].join("\n");
// Exactly 80 columns, so it stays on one line at width 80.
const FULL = 'export const full = ["alpha-alpha", "bravo-bravo", "charlie-charlie", "delta-"];\n';
const TEST_FOLDERS = ["packages/code-explorer/tests", "packages/code-explorer/tests/semantic-tests"];

test("biome:format formats code-explorer's semantic tests at width 80 like its other tests", () => {
  withCheckout((root) => {
    const paths = TEST_FOLDERS.flatMap((folder) => [`${folder}/wide.test.ts`, `${folder}/full.test.ts`]);
    for (const path of paths) {
      write(root, path, path.endsWith("wide.test.ts") ? WIDE : FULL);
    }
    const result = runScript(root, "biome:format", ["--colors=off", ...paths]);
    const output = `${result.stdout}${result.stderr}`;

    assert.equal(result.status, 0, output);
    assert.doesNotMatch(output, /provided but ignored/);
    for (const folder of TEST_FOLDERS) {
      assert.equal(
        readFileSync(join(root, folder, "wide.test.ts"), "utf8"),
        WRAPPED,
        `${folder} wraps a 94-column line`,
      );
      assert.equal(readFileSync(join(root, folder, "full.test.ts"), "utf8"), FULL, `${folder} keeps an 80-column line`);
    }
  });
});
