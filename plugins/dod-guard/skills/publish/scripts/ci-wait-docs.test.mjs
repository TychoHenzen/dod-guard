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

test("E2: on exit 4 the procedure restarts the stuck run once, waits again, then stops and reports both", () => {
  const fragments = [
    `Exit ${EXIT.stuck} means a required check has no check run`,
    "for more than 30 minutes since it was created or restarted",
    `On exit ${EXIT.stuck}, restart the named run once.`,
    "`gh run cancel <run-id> --repo <owner>/<repo>`",
    "`gh run rerun <run-id> --repo <owner>/<repo>`, and run the same wait command again",
    "Restart at most one run per release.",
    `When the wait exits ${EXIT.stuck} again after that restart, stop`,
    "report both stuck runs to the owner: the run name, id, and creation time",
  ];
  assert.deepEqual(missing(procedure(), fragments), []);
});
