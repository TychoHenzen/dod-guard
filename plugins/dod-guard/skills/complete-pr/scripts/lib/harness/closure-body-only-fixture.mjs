import { bodyHash } from "../closure-body-proof.mjs";
import { PROJECT, REPOSITORY } from "./closure-deliveries.mjs";
import { issue, item } from "./closure-entries.mjs";

const NUMBER = 333;
const SCOPE = "Keep a dated friction record entirely in this issue; no code changes.";
const ENTRY = "Observed failure: slow launch; workaround: wait; durable fix: none; verify by test log.";
const CRITERION = "Record the failure, workaround, durable fix and verification.";
const BODY = [
  "<!-- archon:spec kind=chore -->",
  `## Request\n${SCOPE}`,
  `## Acceptance criteria\n- [ ] ${CRITERION}`,
  `## Entries\n${ENTRY}`,
].join("\n\n");
function fixture() {
  const target = { ...issue(NUMBER, { body: BODY }), blockedBy: [] };
  const snapshot = {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: PROJECT,
    items: [item(NUMBER, "In Progress")],
    issues: [target],
    pullRequests: [],
  };
  const evidence = {
    kind: "body-only",
    repository: REPOSITORY,
    issue: NUMBER,
    bodySha256: bodyHash(BODY),
    scopeExcerpt: SCOPE,
    criteria: [
      { criterion: CRITERION, reason: "The dated record explicitly covers all requested fields.", excerpts: [ENTRY] },
    ],
  };
  return { snapshot, evidence };
}
function enrichIssue(args, result) {
  if (args[0] !== "api" || args[1] !== `repos/${REPOSITORY}/issues/${NUMBER}`) return;
  const object = JSON.parse(result.stdout);
  result.stdout = JSON.stringify({
    ...object,
    repository: REPOSITORY,
    sub_issues_summary: { total: 0 },
    issue_dependencies_summary: { blocked_by: 0 },
  });
}

function runnerFor(github, after = () => {}) {
  return (args) => {
    const result = github.runner(args);
    enrichIssue(args, result);
    after(args);
    return result;
  };
}

export { BODY, CRITERION, ENTRY, fixture, NUMBER, runnerFor };
