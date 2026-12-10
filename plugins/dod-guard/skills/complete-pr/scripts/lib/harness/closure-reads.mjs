// What a closure test reads back after a run: a plan's hold, the edits the fake GitHub received,
// and the snapshot a later run would start from.
import { mutating } from "./closure-fake-calls.mjs";
import { fieldOf } from "./closure-project-fields.mjs";

function holdOf(plan, number) {
  return plan.holds.find((hold) => hold.issue === number);
}

// Returns the mutating gh calls aimed at one issue comment, so a test can show which comment was edited.
function patchesTo(github, commentId) {
  return github.calls.filter(
    (args) => mutating(args) && args.some((value) => String(value).endsWith(`/issues/comments/${commentId}`)),
  );
}

// A later run starts from what GitHub now holds, so a rerun on this snapshot checks that
// the writes verify on their own. Each item is read by its own global id, never by number.
function snapshotAfter(snapshot, github) {
  const after = structuredClone(snapshot);
  for (const entry of after.issues) {
    const live = github.state.issues.get(entry.number);
    Object.assign(entry, { state: live.state, state_reason: live.state_reason, comments: live.comments });
  }
  for (const entry of after.items) {
    fieldOf(entry, "Status").value = { name: github.state.statuses.get(entry.id) };
  }
  return after;
}

export { holdOf, patchesTo, snapshotAfter };
