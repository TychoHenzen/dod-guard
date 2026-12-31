// Opt-in squash keeps the reviewed delivery tree, not the source branch's history.
import { stop } from "./completion-error.mjs";

import { requireSha } from "./squash-options.mjs";

async function squashTarget(client, { defaultBranch, trustedHead, options }) {
  const base = await client.getBaseBranchRef(defaultBranch);
  const baseSha = requireSha(base?.sha, "base tip");
  if (baseSha === trustedHead || (await client.countCommitsBehind(baseSha, trustedHead)) !== 0) {
    stop("squash_base_not_in_head", "The accepted head must include the complete current base before squash merging.");
  }
  await requireExcludedAncestor(client, { baseSha, trustedHead, excluded: options.excludeAncestor });
  const head = await client.getCommit(trustedHead);
  if (head.sha !== trustedHead) stop("squash_proof_missing", "The trusted head commit readback disagrees.");
  return {
    baseSha,
    treeSha: requireSha(head.treeSha, "trusted head tree"),
    excluded: options.excludeAncestor,
    message: `${options.squashTitle}\n\n${options.squashBody}`,
  };
}

async function requireExcludedAncestor(client, { baseSha, trustedHead, excluded }) {
  if (excluded === trustedHead || (await client.countCommitsBehind(excluded, trustedHead)) !== 0) {
    stop(
      "squash_excluded_ancestor_invalid",
      "The named excluded commit must be in the source history, before the accepted head.",
    );
  }
  if ((await client.countCommitsBehind(excluded, baseSha)) === 0) {
    stop("squash_excluded_ancestor_on_base", "The named excluded commit is already in protected base history.");
  }
}

const exactParent = (parents, baseSha) => parents.length === 1 && parents[0] === baseSha;

function verifySquashContent(merged, { baseSha, treeSha, mergeSha, message }) {
  if (merged.sha !== mergeSha || merged.treeSha !== treeSha) {
    stop("unverified_squash", `Squash commit ${mergeSha} does not have the exact accepted delivery tree.`);
  }
  if (!exactParent(merged.parents, baseSha)) {
    stop("unverified_squash", `Squash commit ${mergeSha} does not have exactly the verified base parent.`);
  }
  if (merged.message?.trimEnd() !== message) {
    stop("unverified_squash", `Squash commit ${mergeSha} message differs from the accepted message.`);
  }
}

async function verifySquashAncestry(client, { mergeSha, defaultBranch, excluded }) {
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
    method: "squash",
    title: options.squashTitle,
    body: options.squashBody,
  });
  const mergeSha = requireSha(result?.sha, "merge result commit");
  const merged = await client.getCommit(mergeSha);
  verifySquashContent(merged, { ...target, mergeSha });
  await verifySquashAncestry(client, { ...target, mergeSha, defaultBranch });
  return mergeSha;
}

export function requireSquashReadback(completion, pullRequest) {
  if (!completion.options.squash) return;
  if (!completion.squashCommit || pullRequest.mergeCommitSha !== completion.squashCommit) {
    stop("unverified_squash", "The merged pull request does not match this run's verified squash commit.");
  }
}
export async function mergeAcceptedHead(client, completion, trustedHead) {
  const { defaultBranch, pullNumber, options } = completion;
  if (!options.squash) return client.mergePullRequest(pullNumber, trustedHead);
  // An accepted squash is never repeated while GitHub converges its PR readback.
  if (completion.squashCommit) return client.wait(options.pollMs);
  completion.squashCommit = await mergeSquash(client, { defaultBranch, trustedHead, pullNumber, options });
}
