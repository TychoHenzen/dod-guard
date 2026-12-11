// Holds the publish skill's CI wait step to ci-wait.mjs: every exit code the
// script returns has a step, and a stuck run is restarted once, then reported.
// biome-ignore-all lint/correctness/noNodejsModules: node:test reads the shipped skill file
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXIT } from "./ci-wait.mjs";

const SECTION_BREAK = /\r?\n## /u;
const WHITESPACE = /\s+/gu;

function procedure() {
  const markdown = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
  const section = markdown.split(SECTION_BREAK).find((part) => part.split("\n")[0].trim() === "Procedure");
  return (section ?? "").replace(WHITESPACE, " ");
}

const missing = (text, fragments) => fragments.filter((fragment) => !text.includes(fragment));

test("the publish procedure names a step for every exit code ci-wait returns", () => {
  const codes = Object.values(EXIT).map((code) => `Exit ${code}`);
  assert.deepEqual(missing(procedure(), codes), []);
});

test("E2: on exit 4 the procedure restarts each stuck run once, waits again, then stops and reports both", () => {
  const fragments = [
    `Exit ${EXIT.stuck} means a required check has no check run`,
    "for more than 30 minutes since it was created or restarted; it prints one STUCK line for each such run",
    `On exit ${EXIT.stuck}, restart each run named on a STUCK line once, then run the same wait command again.`,
    "`gh run cancel <run-id> --repo <owner>/<repo>`",
    "`gh run rerun <run-id> --repo <owner>/<repo>`",
    "Restart each run at most once per release.",
    `When the wait exits ${EXIT.stuck} again with a STUCK line for a run already restarted, stop`,
    "report both stuck runs to the owner: the run name, id, and creation time",
  ];
  assert.deepEqual(missing(procedure(), fragments), []);
});

test("the restart waits for the cancel a bounded number of reads, then force-cancels, and stops on any failure", () => {
  const fragments = [
    "--json status --jq .status` at most 10 times, 30 seconds apart, until it prints `completed`",
    "If it never does, run `gh api -X POST repos/<owner>/<repo>/actions/runs/<run-id>/force-cancel`",
    "when the cancel, force-cancel, status read or rerun exits non-zero",
    "or when the run still does not read `completed` after the force-cancel",
  ];
  assert.deepEqual(missing(procedure(), fragments), []);
});
