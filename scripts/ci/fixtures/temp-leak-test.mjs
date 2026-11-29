// A node:test file that leaks a temp folder on purpose. Its test passes, so
// only the runner's leftover check can fail the run, which is what
// run-with-temp-root.test.mjs proves.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("leaves a temp folder behind", () => {
  mkdtempSync(join(tmpdir(), "deliberate-leak-"));
});
