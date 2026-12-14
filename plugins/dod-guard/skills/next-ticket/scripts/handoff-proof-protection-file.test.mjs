// The --protection-file option of the finalization proof (#1461): which subcommands take it and how a bad file fails.
import assert from "node:assert/strict";
import test from "node:test";
import {
  BODY_TEXT,
  buildHandoff,
  checkpointRows,
  HEAD_904,
  ROWS_904,
  run,
  usage,
  withCheckpoint,
  withFiles,
} from "./testing/handoff-proof-harness.mjs";
import { PROTECTION_904 } from "./testing/protection-fixtures.mjs";

const NOT_UTF8 = /^--protection-file .* is not UTF-8 text; save it as UTF-8$/u;
const HANDOFF = withCheckpoint(buildHandoff(ROWS_904), checkpointRows());
const SAVED = [
  ["body.md", BODY_TEXT],
  ["handoff.md", HANDOFF],
];

// Runs a subcommand over the saved body and handoff, with the protection file written from protection when
// one is given. An override replaces an option's value, and an undefined value leaves the option out.
async function runWith(subcommand, protection, override = {}) {
  const files = [...SAVED];
  if (protection !== undefined) {
    files.push(["protection.json", protection]);
  }
  return await withFiles(files, ([body, handoff, protectionFile]) => {
    const options = {
      "body-file": body,
      "handoff-file": handoff,
      "head-sha": HEAD_904,
      "protection-file": protectionFile,
    };
    const given = Object.entries({ ...options, ...override }).filter(([, value]) => value !== undefined);
    return run(subcommand, ...given.map(([name, value]) => `--${name}=${value}`));
  });
}

test("post-push never reads the record, so it takes no protection file", async () => {
  assert.deepEqual(
    await runWith("post-push", JSON.stringify(PROTECTION_904)),
    usage(["unknown option --protection-file"]),
  );
});

test("finalization exits 2 when --protection-file is missing, empty or unreadable", async () => {
  const required = usage(["--protection-file=<path> is required"]);

  assert.deepEqual(await runWith("finalization", undefined), required);
  assert.deepEqual(await runWith("finalization", undefined, { "protection-file": "" }), required);
  assert.deepEqual(
    await runWith("finalization", undefined, { "protection-file": "no-such-protection.json" }),
    usage(["cannot read --protection-file no-such-protection.json"]),
  );
});

test("finalization exits 2 and names a protection file that is not JSON or not an object", async () => {
  assert.deepEqual(await runWith("finalization", "not json"), usage(["--protection-file is not valid JSON"]));
  assert.deepEqual(await runWith("finalization", "[]"), usage(["--protection-file must hold a JSON object"]));
  assert.deepEqual(await runWith("finalization", "null"), usage(["--protection-file must hold a JSON object"]));
});

test("finalization refuses a protection file that is not UTF-8 text, and reads one with a UTF-16 byte-order mark", async () => {
  const text = JSON.stringify(PROTECTION_904);
  const refused = await runWith("finalization", Buffer.from(text, "utf16le"));
  const marked = await runWith("finalization", Buffer.from(`\u{feff}${text}`, "utf16le"));

  assert.equal(refused.status, 2);
  assert.match(refused.json.remainder[0], NOT_UTF8);
  assert.deepEqual(marked, { status: 0, json: { outcome: "verified", remainder: [] } });
});
