// Reads whether GitHub can build the merge ref from a REST pull request. The
// conflict rule is the same as complete-pr's requireOpenMergeable. A draft
// reports mergeable_state "draft", so the boolean decides first.
function mergeOutcome(mergeable, mergeableState) {
  if (mergeable === false || mergeableState === "dirty") {
    return "conflict";
  }
  if (mergeable === true) {
    return "clear";
  }
  return "unknown";
}

function pullRequestMergeState(pullRequest) {
  const mergeable = pullRequest?.mergeable ?? null;
  const mergeableState = pullRequest?.mergeable_state ?? null;
  return { mergeable, mergeableState, outcome: mergeOutcome(mergeable, mergeableState) };
}

export { pullRequestMergeState };
