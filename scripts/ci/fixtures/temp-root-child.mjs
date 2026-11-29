// The command run-with-temp-root.test.mjs starts under the runner. It prints
// the temp variables it sees, then cleans up after itself or leaks a folder
// through a grandchild that inherits its environment.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

const { TEMP, TMP, TMPDIR } = process.env;
const seen = { TEMP, TMP, TMPDIR, tmpdir: tmpdir() };
process.stdout.write(`${JSON.stringify(seen)}\n`);

if (process.argv[2] === "clean") {
  rmSync(mkdtempSync(join(tmpdir(), "cleaned-")), { recursive: true });
}

if (process.argv[2] === "grandchild-leak") {
  const leak = [
    "const { mkdtempSync } = require('node:fs');",
    "const { tmpdir } = require('node:os');",
    "mkdtempSync(require('node:path').join(tmpdir(), 'grandchild-leak-'));",
  ].join("\n");
  const run = spawnSync(process.execPath, ["-e", leak], {
    env: { ...process.env },
    stdio: "inherit",
  });
  process.exitCode = run.status ?? 1;
}
