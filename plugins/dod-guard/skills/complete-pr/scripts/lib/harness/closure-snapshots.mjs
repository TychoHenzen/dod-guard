// Whole closure snapshots: the recorded #683 group, the deliveries closed without evidence, and a
// chain of open parents.
import { epicBody, supersedesBody } from "./closure-bodies.mjs";
import { DELIVERIES, PROJECT, REPOSITORY } from "./closure-deliveries.mjs";
import { completionComment, issue, item, pull } from "./closure-entries.mjs";

// options.roots limits which roots carry their supersedes record;
// options.record maps a root to completion-record overrides, or to null for no
// record; options.pull maps a root to pull-request overrides.
function recordedSnapshot(options = {}) {
  const roots = options.roots ?? [818, 820, 840, 841];
  const snapshot = {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: { ...PROJECT },
    items: [item(683, "Backlog")],
    issues: [issue(683, { children: [775, 776, 777, 778], body: epicBody(options) })],
    pullRequests: [],
  };
  for (const root of [818, 820, 840, 841]) {
    const original = DELIVERIES[root].replaces;
    snapshot.items.push(item(original, "Backlog", { parent: 683 }));
    snapshot.issues.push(issue(original, { parent: 683 }));
  }
  for (const root of [818, 820, 840, 841]) {
    const overrides = options.record?.[root];
    const comments = overrides === null ? [] : [completionComment(root, overrides)];
    const body = roots.includes(root) ? supersedesBody([DELIVERIES[root].replaces]) : "## Outcome\n";
    snapshot.items.push(item(root, "Done", { linked: [DELIVERIES[root].pull] }));
    snapshot.issues.push(issue(root, { state: "closed", body, comments }));
    snapshot.pullRequests.push(pull(root, options.pull?.[root]));
  }
  return snapshot;
}

// #831 with child #832, and #833: merged, closed by closing keywords, and set
// Done while live rows were pending, with no completion record on any of them.
// options.record833 gives #833 a completion record with those overrides.
function closedWithoutEvidence(options = {}) {
  const comments833 = options.record833 ? [completionComment(833, options.record833)] : [];
  return {
    repository: REPOSITORY,
    defaultBranch: "master",
    project: { ...PROJECT },
    items: [
      item(831, "Done", { linked: [DELIVERIES[831].pull] }),
      item(832, "Done", { parent: 831 }),
      item(833, "Done", { linked: [DELIVERIES[833].pull] }),
    ],
    issues: [
      issue(831, { state: "closed", children: [832] }),
      issue(832, { state: "closed", parent: 831 }),
      issue(833, { state: "closed", comments: comments833 }),
    ],
    pullRequests: [pull(831), pull(833)],
  };
}

// A chain of open parents above one replaced original: #777 under #2001,
// #2001 under #2002, and so on up to #2000 + depth.
function chainSnapshot(depth) {
  const snapshot = recordedSnapshot({ roots: [840] });
  snapshot.items = snapshot.items.filter(({ content }) => [777, 840].includes(content.number));
  snapshot.issues = snapshot.issues.filter(({ number }) => [777, 840].includes(number));
  snapshot.pullRequests = [pull(840)];
  let child = 777;
  for (let level = 1; level <= depth; level += 1) {
    const parent = 2000 + level;
    snapshot.issues.find(({ number }) => number === child).parent = { repository: REPOSITORY, number: parent };
    snapshot.items.push(item(parent, "Backlog"));
    snapshot.issues.push(
      issue(parent, { children: [child], body: `## Acceptance criteria\n\n- [ ] Done by #${child}\n` }),
    );
    child = parent;
  }
  return snapshot;
}

export { chainSnapshot, closedWithoutEvidence, recordedSnapshot };
