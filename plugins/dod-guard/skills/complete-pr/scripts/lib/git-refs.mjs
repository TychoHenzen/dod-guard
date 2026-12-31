// Git refs and commits of one repository, read and written over REST.
import { ghJson, githubResponseContractError, isHttpNotFound } from "./gh-runner.mjs";

export function encodeBranch(branchName) {
  return branchName
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function readBranchRef(repository, branchName, commandRunner) {
  const encodedBranch = encodeBranch(branchName);
  const { data, result } = ghJson(["api", `repos/${repository}/git/ref/heads/${encodedBranch}`], [0, 1], commandRunner);
  if (isHttpNotFound(result)) {
    return null;
  }
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || "Failed to read remote branch ref.");
  }
  if (!isNonEmptyString(data?.object?.sha)) {
    throw githubResponseContractError(
      `repos/${repository}/git/ref/heads/${encodedBranch}`,
      "a branch ref with a commit SHA",
    );
  }
  return { sha: data.object.sha };
}

export function deleteBranchRef(repository, branchName, commandRunner) {
  const encodedBranch = encodeBranch(branchName);
  commandRunner(["api", "--method", "DELETE", `repos/${repository}/git/refs/heads/${encodedBranch}`]);
}

export function readCommit(repository, sha, commandRunner) {
  const { data } = ghJson(["api", `repos/${repository}/commits/${sha}`], [0], commandRunner);
  const treeSha = data.commit?.tree?.sha;
  const message = data.commit?.message;
  return {
    parents: data.parents.map((parent) => parent.sha),
    sha: data.sha,
    ...(treeSha && { treeSha }),
    ...(typeof message === "string" && { message }),
  };
}

// Counts the commits of baseSha that headSha lacks. One commit per page keeps the response small;
// behind_by still counts them all.
export function readCommitsBehind(repository, { baseSha, headSha }, commandRunner) {
  const endpoint = `repos/${repository}/compare/${baseSha}...${headSha}?per_page=1`;
  const { data } = ghJson(["api", endpoint], [0], commandRunner);
  const behindBy = data?.behind_by;
  if (!Number.isInteger(behindBy) || behindBy < 0) {
    throw githubResponseContractError(endpoint, "a commit comparison with a behind_by count");
  }
  return behindBy;
}
