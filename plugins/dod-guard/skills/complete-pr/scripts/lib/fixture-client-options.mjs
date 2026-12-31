export const pendingChecks = [{ bucket: "pending", name: "build-test", state: "IN_PROGRESS" }];
export const passingChecks = [{ bucket: "pass", name: "build-test", state: "SUCCESS" }];

export function nextValue(values) {
  if (values.length > 1) {
    return values.shift();
  }
  return values[0];
}

// Lists the client copies, each with a fresh default, so one test never changes another's script.
const DEFAULT_LISTS = {
  checks: () => [passingChecks],
  issues: () => [[{ number: 24, state: "CLOSED", url: "issue" }]],
  projectStatuses: () => [["Done"]],
  pulls: () => [],
  refs: () => [{ sha: "head-1" }, null],
  reviewThreads: () => [[]],
  reviewCoverage: () => [{ state: "none" }],
};

// Lists that stay null unless a test scripts them, so the client falls back to the last pull request read.
const OPTIONAL_LISTS = ["baseRefs", "pullRefs", "sourceRefs"];

// Options a test sets to make one call fail, to replace one reader, or to script one answer.
const PASS_THROUGH_OPTIONS = [
  "ciCheckRunsReader",
  "commitsBehind",
  "deleteBranchError",
  "enableRepositoryError",
  "projectStatusReader",
  "requiredChecksError",
  "requiredChecksReader",
  "runJobCounts",
  "skippedChecksReader",
  // biome-ignore lint/security/noSecrets: Option name, not a credential.
  "upToDateRequired",
  "workflowDispatchError",
];

export function copyLists(options) {
  const lists = {};
  for (const [name, createDefault] of Object.entries(DEFAULT_LISTS)) {
    lists[name] = [...(options[name] ?? createDefault())];
  }
  for (const name of OPTIONAL_LISTS) {
    lists[name] = options[name] ? [...options[name]] : null;
  }
  return lists;
}

export function passThrough(options) {
  return Object.fromEntries(PASS_THROUGH_OPTIONS.map((name) => [name, options[name]]));
}
