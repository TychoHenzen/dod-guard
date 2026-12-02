// An Ubuntu mirror outage failed build-test 9 times on 2026-11-11 (#1222) because one step both downloaded Chromium
// and installed its apt packages. The download stays required; the package install is best-effort and bounded.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WORKFLOW = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const JOB_HEADER = "\n  build-test:\n";
const NEXT_JOB = /^ {2}[\w-]+:$/m;
const STEP_START = /^ {6}- /m;
const CONTINUE_ON_ERROR_KEY = /^ +continue-on-error:/m;
const WITH_DEPS_RUN = /run:.*--with-deps/;
const DOWNLOAD = "Install Playwright Chromium";
const PACKAGES = "Install Chromium system packages";
const WARNING = "Report skipped Chromium system packages";
const EXPECTED_STEPS = [
  { name: DOWNLOAD, lines: ["run: npx playwright install chromium"] },
  {
    name: PACKAGES,
    lines: [
      "id: chromium-deps",
      "continue-on-error: true",
      "timeout-minutes: 5",
      "run: npx playwright install-deps chromium",
    ],
  },
  {
    name: WARNING,
    lines: [
      "if: steps.chromium-deps.outcome != 'success'",
      'run: echo "::warning title=Chromium system packages skipped::',
    ],
  },
];
// The build-test job as master 98ef5b96 had it, which the layout check must reject.
const OLD_LAYOUT = [
  "jobs:",
  "  build-test:",
  "    steps:",
  "      - run: npm run build",
  "      - name: Install Playwright Chromium",
  "        run: npx playwright install --with-deps chromium",
  "      - run: npm test",
  "  windows-shell-helpers:",
].join("\n");

function buildTestSteps(workflow) {
  const start = workflow.indexOf(JOB_HEADER);
  assert.notEqual(start, -1, "the workflow has no build-test job");
  const body = workflow.slice(start + JOB_HEADER.length);
  const end = body.search(NEXT_JOB);
  const job = end === -1 ? body : body.slice(0, end);
  return job
    .split(STEP_START)
    .slice(1)
    .map((step) => step.trimEnd());
}

function stepNamed(steps, name) {
  return steps.find((step) => step.startsWith(`name: ${name}\n`)) ?? "";
}

function stepHeads(steps) {
  return steps.map((step) => step.split("\n")[0]);
}

function missingLines(steps) {
  return EXPECTED_STEPS.flatMap(({ name, lines }) =>
    lines.filter((line) => !stepNamed(steps, name).includes(line)).map((line) => `${name}: ${line}`),
  );
}

test("build-test downloads Chromium in a required step, then installs its packages best-effort", () => {
  const steps = buildTestSteps(WORKFLOW);

  assert.deepEqual(missingLines(steps), []);
  assert.deepEqual(stepHeads(steps).slice(-4), [...EXPECTED_STEPS.map(({ name }) => `name: ${name}`), "run: npm test"]);
  assert.doesNotMatch(stepNamed(steps, DOWNLOAD), CONTINUE_ON_ERROR_KEY);
  assert.doesNotMatch(WORKFLOW, WITH_DEPS_RUN);
});

test("the layout check rejects the single --with-deps step", () => {
  const steps = buildTestSteps(OLD_LAYOUT);

  assert.deepEqual(stepHeads(steps), ["run: npm run build", `name: ${DOWNLOAD}`, "run: npm test"]);
  assert.deepEqual(missingLines(steps), [
    `${DOWNLOAD}: run: npx playwright install chromium`,
    `${PACKAGES}: id: chromium-deps`,
    `${PACKAGES}: continue-on-error: true`,
    `${PACKAGES}: timeout-minutes: 5`,
    `${PACKAGES}: run: npx playwright install-deps chromium`,
    `${WARNING}: if: steps.chromium-deps.outcome != 'success'`,
    `${WARNING}: run: echo "::warning title=Chromium system packages skipped::`,
  ]);
  assert.match(OLD_LAYOUT, WITH_DEPS_RUN);
});
