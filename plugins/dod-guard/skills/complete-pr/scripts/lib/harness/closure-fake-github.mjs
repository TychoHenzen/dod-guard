// An in-memory GitHub for closure apply and record tests.
import { commentEdit, issueReply, pullReply } from "./closure-fake-issues.mjs";
import { projectReply } from "./closure-fake-project.mjs";
import { statusName } from "./closure-project-fields.mjs";

// Project items are keyed by their global id. Each gets a numeric id from its sorted global id,
// so the id a write names never depends on the order the snapshot lists its items in.
function fakeState(snapshot) {
  const sortedIds = snapshot.items.map((entry) => entry.id).sort();
  const items = snapshot.items.map((entry) => [
    entry.id,
    { numericId: sortedIds.indexOf(entry.id) + 1, number: entry.content.number, repository: entry.content.repository },
  ]);
  return {
    issues: new Map(snapshot.issues.map((entry) => [entry.number, structuredClone(entry)])),
    pulls: new Map(snapshot.pullRequests.map((entry) => [entry.number, entry])),
    items: new Map(items),
    statuses: new Map(snapshot.items.map((entry) => [entry.id, statusName(entry)])),
    nextComment: 9000,
  };
}

function reply(state, args) {
  const endpoint = args.find((value) => /^(repos|users)\//.test(String(value)));
  if (endpoint.startsWith("users/")) return projectReply(state, args, endpoint);
  if (endpoint.includes("/issues/comments/")) return commentEdit(state, args, endpoint);
  if (endpoint.includes("/pulls/")) return pullReply(state, endpoint);
  return issueReply(state, args, endpoint);
}

// Answers the REST calls closure apply and record make and records every call in order. It can
// fail the first call a predicate matches, or accept a close without performing it.
function fakeGitHub(snapshot, { failOnce = null, ignoreClose = false } = {}) {
  const state = { ...fakeState(snapshot), ignoreClose };
  const calls = [];
  let failure = failOnce;
  const runner = (args) => {
    calls.push(args);
    if (failure?.(args)) {
      failure = null;
      return { status: 1, stderr: "simulated failure", stdout: "" };
    }
    return reply(state, args);
  };
  return { runner, calls, state };
}

export { fakeGitHub };
