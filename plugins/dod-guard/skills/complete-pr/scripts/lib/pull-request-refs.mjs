// Read and validate GitHub's temporary pull refs without changing them.
import { ghJson, githubResponseContractError, githubResponseError, isHttpNotFound } from "./gh-runner.mjs";

const PULL_REQUEST_REF_KINDS = new Set(["head", "merge"]);

function normalizePullRequestRefs(data, pullNumber, endpoint) {
  if (!Array.isArray(data)) {
    throw githubResponseError(endpoint, "an array of pull-request refs");
  }

  const prefix = `refs/pull/${pullNumber}/`;
  const seen = new Set();
  return data.map((ref) => {
    const kind = pullRequestRefKind(ref, prefix, endpoint);
    if (seen.has(ref.ref)) {
      throw githubResponseContractError(endpoint, "unique pull-request refs");
    }
    seen.add(ref.ref);
    return { kind, ref: ref.ref, sha: pullRequestRefSha(ref, endpoint) };
  });
}

function pullRequestRefKind(ref, prefix, endpoint) {
  if (!ref || typeof ref.ref !== "string" || !ref.ref.startsWith(prefix)) {
    throw githubResponseContractError(endpoint, "well-formed pull-request refs");
  }
  const kind = ref.ref.slice(prefix.length);
  if (!PULL_REQUEST_REF_KINDS.has(kind)) {
    throw githubResponseContractError(endpoint, "only head and merge pull-request refs");
  }
  return kind;
}

function pullRequestRefSha(ref, endpoint) {
  const sha = ref.object?.sha;
  if (typeof sha !== "string" || sha.trim().length === 0) {
    throw githubResponseContractError(endpoint, "pull-request refs with commit SHAs");
  }
  return sha;
}

function pullRequestRefsEndpoint(repository, pullNumber) {
  return `repos/${repository}/git/matching-refs/pull/${pullNumber}/`;
}

export function readPullRequestRefs(repository, pullNumber, commandRunner) {
  const { data, result } = ghJson(["api", pullRequestRefsEndpoint(repository, pullNumber)], [0, 1], commandRunner);
  if (isHttpNotFound(result)) {
    return [];
  }
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || "Failed to read pull-request refs.");
  }
  return normalizePullRequestRefs(data, pullNumber, pullRequestRefsEndpoint(repository, pullNumber));
}
