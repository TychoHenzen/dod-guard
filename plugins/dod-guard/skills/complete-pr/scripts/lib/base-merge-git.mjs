// The git reads behind lib/base-merge-chain.mjs. Each takes the runner the CLI built for the checkout,
// and none of them writes to the repository.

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

export { automaticMergeTree, ChainReadError, isAncestor, parentsOf, resolveCommit, SHA, treeOf };
