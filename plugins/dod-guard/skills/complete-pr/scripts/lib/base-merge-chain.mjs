// Judges how a pull request head moved away from the commit its ## Preflight checkpoint names. Only a chain
// of merges of the base branch that change none of the pull request's own work qualifies, which is what
// "Update branch" on the pull request page makes; complete-pr then rebinds the handoff instead of stopping.
// Every read goes through the git runner it is given, and nothing here writes to the repository.

const SHA = /^[0-9a-f]{40}$/u;
const WHITESPACE = /\s+/u;
const LINE_BREAK = /\r?\n/u;

// A commit the checkout lacks or a git failure, which no judgement can settle. The CLI reports it as exit 2.
class ChainReadError extends Error {}

function resolveCommit(git, name) {
  let sha = "";
  try {
    sha = git(["rev-parse", "--verify", "--quiet", `${name}^{commit}`]).stdout.trim();
  } catch {
    sha = "";
  }
  if (!SHA.test(sha)) {
    throw new ChainReadError(`${name} is not a commit in this checkout; fetch the pull request head and base first`);
  }
  return sha;
}

function isAncestor(git, ancestor, descendant) {
  return git(["merge-base", "--is-ancestor", ancestor, descendant], [0, 1]).status === 0;
}

function parentsOf(git, commit) {
  return git(["rev-list", "--parents", "-n", "1", commit]).stdout.trim().split(WHITESPACE).slice(1);
}

// The tree git's own merge writes for the two parents, or null when that merge conflicts.
function automaticMergeTree(git, first, second) {
  const result = git(["merge-tree", "--write-tree", "--no-messages", first, second], [0, 1]);
  if (result.status !== 0) {
    return null;
  }
  return result.stdout.trim().split(LINE_BREAK)[0];
}

function treeOf(git, commit) {
  return git(["rev-parse", `${commit}^{tree}`]).stdout.trim();
}

// The parent that carries the checkpoint commit continues the chain; the other must come from the base branch.
function splitParents(git, commit, chain) {
  const parents = parentsOf(git, commit);
  if (parents.length !== 2) {
    return { refusal: `commit ${commit} is not a merge of two parents, so it can carry work no one reviewed` };
  }
  const onChain = parents.filter((parent) => isAncestor(git, chain.checkpointHead, parent));
  if (onChain.length !== 1) {
    return { refusal: `merge ${commit} has ${onChain.length} parents that carry ${chain.checkpointHead}, not one` };
  }
  const [chainParent] = onChain;
  return { chainParent, baseParent: parents.find((parent) => parent !== chainParent) };
}

// A merge whose tree equals git's automatic merge of its parents brought in the base branch and nothing else.
function judgeMerge(git, commit, chain) {
  const split = splitParents(git, commit, chain);
  if (split.refusal) {
    return split;
  }
  const { baseParent, chainParent } = split;
  if (!isAncestor(git, baseParent, chain.baseTip)) {
    return { refusal: `merge ${commit} brings in ${baseParent}, which is not on ${chain.baseRef}` };
  }
  const tree = automaticMergeTree(git, chainParent, baseParent);
  if (tree === null) {
    return { refusal: `merge ${commit} of ${baseParent} conflicts, so conflict triage handles it` };
  }
  if (tree !== treeOf(git, commit)) {
    return {
      refusal: `merge ${commit} changes the pull request's own work: its files differ from git's merge of its parents`,
    };
  }
  return { merge: { sha: commit, chainParent, baseParent } };
}

function refused(reason) {
  return { outcome: "refused", reasons: [reason] };
}

// Walks back from the head one merge at a time. Each step moves to an ancestor that still carries the
// checkpoint commit, so the walk ends at that commit or at the first commit that does not qualify.
function judgeBaseMergeChain(git, { baseRef, checkpointHead, headSha }) {
  const chain = { baseRef, baseTip: resolveCommit(git, baseRef), checkpointHead: resolveCommit(git, checkpointHead) };
  const head = resolveCommit(git, headSha);
  if (head === chain.checkpointHead) {
    return { outcome: "unmoved", checkpointHead: head, headSha: head, merges: [] };
  }
  if (!isAncestor(git, chain.checkpointHead, head)) {
    return refused(`head ${head} does not descend from ${chain.checkpointHead}, so the branch was rewritten`);
  }
  const merges = [];
  for (let commit = head; commit !== chain.checkpointHead; ) {
    const step = judgeMerge(git, commit, chain);
    if (step.refusal) {
      return refused(step.refusal);
    }
    merges.unshift(step.merge);
    commit = step.merge.chainParent;
  }
  const message =
    `The head moved from ${chain.checkpointHead} to ${head} by ${merges.length} merge(s) of ${baseRef} ` +
    "that change none of the pull request's own work.";
  return { outcome: "base-merges", checkpointHead: chain.checkpointHead, headSha: head, merges, message };
}

export { ChainReadError, judgeBaseMergeChain, SHA };
