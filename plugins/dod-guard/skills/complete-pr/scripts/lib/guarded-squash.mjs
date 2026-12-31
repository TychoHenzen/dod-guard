// Opt-in squash keeps the reviewed delivery tree, not the source branch's history.
import { stop } from "./completion-error.mjs";

const SHA = /^[0-9a-f]{40}$/u;

function requireSha(value, what) {
  if (!SHA.test(value ?? "")) stop("squash_proof_missing", `Missing ${what} for guarded squash.`);
  return value;
}

function validMessage({ squashTitle, squashBody }) {
  return typeof squashTitle === "string" && squashTitle.trim() === squashTitle &&
    squashTitle.length > 0 && !/[\r\n\0]/u.test(squashTitle) &&
    typeof squashBody === "string" && squashBody.trim() === squashBody &&
    squashBody.length > 0 && !/[\r\0]/u.test(squashBody);
}

export function requireSquashAllowed(options, repository) {
  if (!options.squash) return;
  if (repository.squashMergeAllowed !== true) {
    stop("squash_not_allowed", "This repository does not allow squash merging.");
  }
  if (!validMessage(options)) stop("squash_message_missing", "Explicit clean squash title and body are required.");
  requireSha(options.pushedHead, "accepted pushed head");
  requireSha(options.excludeAncestor, "excluded ancestor");
}

async function squashTarget(client, { defaultBranch, trustedHead, options }) {
  const base = await client.getBaseBranchRef(defaultBranch);
  const baseSha = requireSha(base?.sha, "base tip");
  if (baseSha === trustedHead || (await client.countCommitsBehind(baseSha, trustedHead)) !== 0) {
    stop("squash_base_not_in_head", "The accepted head must include the complete current base before squash merging.");
  }
  await requireExcludedAncestor(client, { baseSha, trustedHead, excluded: options.excludeAncestor });
  const head = await client.getCommit(trustedHead);
  if (head.sha !== trustedHead) stop("squash_proof_missing", "The trusted head commit readback disagrees.");
  return { baseSha, treeSha: requireSha(head.treeSha, "trusted head tree"),
    excluded: options.excludeAncestor, message: `${options.squashTitle}\n\n${options.squashBody}` };
}

async function requireExcludedAncestor(client, { baseSha, trustedHead, excluded }) {
  if (excluded === trustedHead || (await client.countCommitsBehind(excluded, trustedHead)) !== 0) {
    stop("squash_excluded_ancestor_invalid", "The named excluded commit must be in the source history, before the accepted head.");
  }
  if ((await client.countCommitsBehind(excluded, baseSha)) === 0) {
    stop("squash_excluded_ancestor_on_base", "The named excluded commit is already in protected base history.");
  }
}

async function verifySquashCommit(client, { baseSha, treeSha, mergeSha, defaultBranch, excluded, message }) {
  const merged = await client.getCommit(mergeSha);
  if (merged.sha !== mergeSha || merged.treeSha !== treeSha) {
    stop("unverified_squash", `Squash commit ${mergeSha} does not have the exact accepted delivery tree.`);
  }
  if (merged.parents.length !== 1 || merged.parents[0] !== baseSha) {
    stop("unverified_squash", `Squash commit ${mergeSha} does not have exactly the verified base parent.`);
  }
  if (merged.message?.trimEnd() !== message) stop("unverified_squash", `Squash commit ${mergeSha} message differs from the accepted message.`);
  if ((await client.countCommitsBehind(excluded, mergeSha)) === 0) {
    stop("unverified_squash", `Excluded source commit is in the ancestry of squash commit ${mergeSha}.`);
  }
  const current = await client.getBaseBranchRef(defaultBranch);
  const currentSha = requireSha(current?.sha, "merged base tip");
  if ((await client.countCommitsBehind(mergeSha, currentSha)) !== 0) {
    stop("unverified_squash", `Squash commit ${mergeSha} is not reachable from the protected base.`);
  }
}

export async function mergeSquash(client, { defaultBranch, trustedHead, pullNumber, options }) {
  if (trustedHead !== options.pushedHead) stop("unexpected_head_change", "Squash authority names a different head.");
  const target = await squashTarget(client, { defaultBranch, trustedHead, options });
  const result = await client.mergePullRequest(pullNumber, trustedHead, {
    method: "squash", title: options.squashTitle, body: options.squashBody,
  });
  const mergeSha = requireSha(result?.sha, "merge result commit");
  await verifySquashCommit(client, { ...target, mergeSha, defaultBranch });
  return mergeSha;
}

export function requireSquashReadback(completion, pullRequest) {
  if (!completion.options.squash) return;
  if (!completion.squashCommit || pullRequest.mergeCommitSha !== completion.squashCommit) {
    stop("unverified_squash", "The merged pull request does not match this run's verified squash commit.");
  }
}
