// Pull requests of one repository: read, refs, ready, merge, and base update.
import { CompletionError } from "./completion-error.mjs";
import { ghJson, githubResponseContractError } from "./gh-runner.mjs";

import { mergeGuardedPull } from "./pull-merge.mjs";

export { readPullRequestRefs } from "./pull-request-refs.mjs";

const READY_MUTATION = [
  "mutation($pullRequestId: ID!) {",
  "markPullRequestReadyForReview(input: { pullRequestId: $pullRequestId }) {",
  "pullRequest { isDraft }",
  "}",
  "}",
].join(" ");

function mergeableName(mergeable) {
  if (mergeable === true) {
    return "MERGEABLE";
  }
  return mergeable === false ? "CONFLICTING" : "UNKNOWN";
}

function pullRequestState(data) {
  if (data.merged_at) {
    return "MERGED";
  }
  return upperOrNull(data.state);
}

// Reads the branch, repository, and SHA of a pull request's base or head ref, with null for each absent value.
function refFields(ref) {
  const { ref: branch = null, repo, sha = null } = ref ?? {};
  return { branch, repository: repo?.full_name ?? null, sha };
}

function upperOrNull(value) {
  return value?.toUpperCase() ?? null;
}

export function normalizePullRequest(data, repository) {
  const base = refFields(data.base);
  const head = refFields(data.head);

  return {
    baseBranch: base.branch,
    baseSha: base.sha,
    headBranch: head.branch,
    headRepository: head.repository,
    headSha: head.sha,
    isCrossRepository: head.repository !== repository,
    isDraft: data.draft === true,
    mergeCommitSha: data.merge_commit_sha ?? null,
    mergeState: upperOrNull(data.mergeable_state),
    mergeable: mergeableName(data.mergeable),
    number: data.number,
    state: pullRequestState(data),
    url: data.html_url ?? null,
  };
}

export function readPullRequest(repository, pullNumber, commandRunner) {
  const { data } = ghJson(["api", `repos/${repository}/pulls/${pullNumber}`], [0], commandRunner);
  return normalizePullRequest(data, repository);
}

export function markReady(repository, pullNumber, commandRunner) {
  const pullEndpoint = `repos/${repository}/pulls/${pullNumber}`;
  const { data: pullRequest } = ghJson(["api", pullEndpoint], [0], commandRunner);
  if (typeof pullRequest?.node_id !== "string" || pullRequest.node_id.trim().length === 0) {
    throw githubResponseContractError(pullEndpoint, "a pull request node ID");
  }

  const { data } = ghJson(
    ["api", "graphql", "-f", `query=${READY_MUTATION}`, "-F", `pullRequestId=${pullRequest.node_id}`],
    [0],
    commandRunner,
  );
  if (data?.data?.markPullRequestReadyForReview?.pullRequest?.isDraft !== false) {
    throw new CompletionError(
      "ready_transition_failed",
      `Pull request #${pullNumber} remained a draft after the ready transition.`,
    );
  }
}

export function mergePullRequest(guardedPull, commandRunner) {
  return mergeGuardedPull(guardedPull, commandRunner, readPullRequest);
}

export function updateBranch({ repository, pullNumber, expectedHead }, commandRunner) {
  commandRunner([
    "api",
    "--method",
    "PUT",
    `repos/${repository}/pulls/${pullNumber}/update-branch`,
    "-f",
    `expected_head_sha=${expectedHead}`,
  ]);
}
