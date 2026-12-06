// The review plan and investigator answers shared by the plan check, statuses
// and briefs tests: three slots, one question per lens but the excluded one.

// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { readFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import { join } from "node:path";
import { planHash } from "../lib/plan-hash.mjs";
import { run, write } from "../lib/review-findings-cli.test-support.mjs";

const PATTERN_FACT = "The pattern accepts any host that ends in example.com";
const SEARCHED = "src/host.mjs and test/host.test.mjs";
const TYPO_REASON = "Only a typo fix in prose";

const ask = (id, lens, file) => ({ id, lens, question: `What does ${id} show?`, files: [file], risk: `Risk of ${id}` });
const F1 = ask("F1", "review-pr-feature", "src/host.mjs");
const R1 = ask("R1", "review-pr-reliability", "test/host.test.mjs");
// The planner may copy the Agent tool's prefixed name into `lens`.
const D1 = ask("D1", "dod-guard:review-pr-design", "src/host.mjs");
const PLAN = [
  { slot: "criterion:1", questions: [F1, R1] },
  { slot: "file:src/host.mjs", questions: [D1] },
  { slot: "file:docs/notes.md", excluded: { lens: "review-pr-hygiene", reason: TYPO_REASON } },
];
const ANSWERS = [
  { id: "F1", slot: "criterion:1", status: "answered", path: "src/host.mjs", line: 14, fact: PATTERN_FACT },
  { id: "R1", slot: "criterion:1", status: "unanswered", searched: SEARCHED },
  { id: "D1", slot: "file:src/host.mjs", status: "answered", path: "src/host.mjs", line: 3, fact: "It exports it" },
];

function files(dir, { plan = PLAN, answers = ANSWERS, hash = planHash(plan) } = {}) {
  return {
    plan: write(dir, "plan.json", plan),
    answers: write(dir, "answers.json", { planHash: hash, headSha: "e".repeat(40), answers }),
    briefs: join(dir, "briefs"),
  };
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const statuses = (paths, ...extra) => run(["statuses", `--plan=${paths.plan}`, `--answers=${paths.answers}`, ...extra]);
const briefs = (paths) =>
  run(["briefs", `--plan=${paths.plan}`, `--answers=${paths.answers}`, `--out-dir=${paths.briefs}`]);

export { ANSWERS, briefs, D1, F1, files, PATTERN_FACT, PLAN, R1, readJson, SEARCHED, statuses, TYPO_REASON };
