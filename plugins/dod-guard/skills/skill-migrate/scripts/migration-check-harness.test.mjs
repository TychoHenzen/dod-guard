// Holds the harness that every migration-check test runs the CLI through: a killed run is reported as a timeout
// with its limit, and the limit leaves room for a loaded machine.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { CLI_TIMEOUT_MS, runScript } from "./harness/migration-check-harness.mjs";

// A full local run of test:dod-guard-skills on Windows killed a CLI run after 10 s, and the case took about 13 s.
const MEASURED_LOADED_RUN_MS = 13_000;
const SHORT_LIMIT_MS = 300;
const TIMED_OUT = new RegExp(`timed out after ${SHORT_LIMIT_MS} ms`, "u");
const NAMES_SCRIPT = /hang\.mjs/u;
const NAMES_JSON = /JSON/u;

describe("migration-check harness", () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "migration-check-harness-"));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const script = (name, text) => {
    const path = join(dir, name);
    writeFileSync(path, text);
    return path;
  };

  it("E5: a run killed by its time limit fails by naming the timeout and its limit", () => {
    const hang = script("hang.mjs", "setInterval(() => {}, 1000);\n");
    assert.throws(
      () => runScript(hang, ["notes.md", "--json"], SHORT_LIMIT_MS),
      (error) => {
        assert.match(error.message, TIMED_OUT);
        assert.match(error.message, NAMES_SCRIPT);
        assert.doesNotMatch(error.message, NAMES_JSON);
        return true;
      },
    );
  });

  it("E5: the limit is above the 13 s a loaded machine took", () => {
    assert.ok(CLI_TIMEOUT_MS > MEASURED_LOADED_RUN_MS, `${CLI_TIMEOUT_MS} ms must exceed ${MEASURED_LOADED_RUN_MS} ms`);
  });

  it("Keeps: a run that exits non-zero returns its code and its output", () => {
    const failing = script("fail.mjs", 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3);\n');
    assert.deepEqual(runScript(failing, []), { code: 3, stdout: "out", stderr: "err" });
  });

  it("Keeps: a run that exits zero returns its output", () => {
    const quiet = script("ok.mjs", 'process.stdout.write("fine");\n');
    assert.deepEqual(runScript(quiet, []), { code: 0, stdout: "fine", stderr: "" });
  });
});
