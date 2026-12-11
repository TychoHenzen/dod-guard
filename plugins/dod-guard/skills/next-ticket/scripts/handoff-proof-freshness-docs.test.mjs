import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BODY_TEXT,
  buildHandoff,
  HEAD_904,
  ROWS_904,
  withFiles,
  withStaleRow,
} from "./testing/handoff-proof-harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.join(here, "..", "..", "..");
const SKILL = readFileSync(path.join(here, "..", "SKILL.md"), "utf8");
const SENTENCE_START = "After the handoff is pushed";
const NODE_COMMAND = /`(node [^`]+)`/;
const OPTIONAL_GROUP = /\[[^\]]*\]/g;
const WHITESPACE = /\s+/;
const PLACEHOLDER_OPTION = /^--([a-z-]+)=<[a-z]+>$/;

// The skill once told an agent to rerun the refinement proof with the pushed head, and the CLI refuses
// --head-sha there with exit 2 (#1433). So the command is taken from the sentence itself and run as written.
function freshnessCommand(skill) {
  const start = skill.indexOf(SENTENCE_START);
  if (start === -1) {
    throw new Error(`SKILL.md has no sentence starting "${SENTENCE_START}"`);
  }
  const command = NODE_COMMAND.exec(skill.slice(start, skill.indexOf("\n", start)));
  if (!command) {
    throw new Error(`the "${SENTENCE_START}" sentence names no node command`);
  }
  return command[1];
}

// An optional [--flag=<value>] group is left out, as an agent with nothing to pass for it would.
function argumentsFor(command, values) {
  const [, script, ...options] = command.replace(OPTIONAL_GROUP, "").trim().split(WHITESPACE);
  const filled = options.map((option) =>
    option.replace(PLACEHOLDER_OPTION, (_option, name) => {
      if (!Object.hasOwn(values, name)) {
        throw new Error(`no test value for --${name} in ${command}`);
      }
      return `--${name}=${values[name]}`;
    }),
  );
  return [script.replace("<plugin-root>", PLUGIN_ROOT), ...filled];
}

function runFreshness(handoff) {
  return withFiles(
    [
      ["body.md", BODY_TEXT],
      ["handoff.md", handoff],
    ],
    ([bodyFile, handoffFile]) => {
      const values = { "body-file": bodyFile, "handoff-file": handoffFile, "head-sha": HEAD_904 };
      const result = spawnSync(process.execPath, argumentsFor(freshnessCommand(SKILL), values), { encoding: "utf8" });
      return { status: result.status, json: JSON.parse(result.stdout) };
    },
  );
}

test("next-ticket's freshness command, run as written, verifies a pushed handoff with no usage error", async () => {
  assert.deepEqual(await runFreshness(buildHandoff(ROWS_904)), {
    status: 0,
    json: { outcome: "verified", remainder: [] },
  });
});

test("next-ticket's freshness command names a handoff row bound to another head", async () => {
  const { status, json } = await runFreshness(buildHandoff(withStaleRow(ROWS_904)));

  assert.equal(status, 1);
  assert.ok(json.remainder.includes(`acceptance matrix: R1 is bound to head deadbeef, expected ${HEAD_904}`));
});
