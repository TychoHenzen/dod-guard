import { hasSupersedesRecord, namedOriginals } from "../../../../lib/supersedes-record.mjs";
import { sameRepository } from "./project-reads.mjs";
import { archivedIssueItems } from "./snapshot-archived-list.mjs";
import { issueRecord } from "./snapshot-issues.mjs";
import { shapeItem } from "./snapshot-items.mjs";
import { itemEndpoint } from "./snapshot-project.mjs";
import { pullRequestRecords } from "./snapshot-pulls.mjs";
import { readJson } from "./snapshot-runner.mjs";
import { followSubIssues } from "./snapshot-subissues.mjs";

// An archived replacement is still a root that its original waits on: the Project's auto-archive
// workflow archives a root without anyone choosing to, and an archived root that was never delivered
// must keep its original open. The snapshot's own items never hold an archived item, and no archived
// item is read for its own issues and pullRequests. The records an archived root's delivery is judged
// from go under `archivedReplacements` instead, and only supersedes records and the delivery of those
// roots are read from them.

// One archived item in the shape of an items list row.
function readItem({ databaseId }, { basePath, project, fieldIds, read }) {
  const endpoint = itemEndpoint(basePath, project.number, databaseId, fieldIds);
  return shapeItem(readJson(read, endpoint, ["api", endpoint]), fieldIds, endpoint);
}

function archivedChildren(record, archived, repository) {
  return record.children
    .filter((child) => sameRepository(child.repository, repository))
    .map((child) => archived.get(child.number))
    .filter((entry) => entry !== undefined);
}

// Whether any rule can still ask about this archived item's delivery: it carries a supersedes record
// that names an issue which is listed or not closed and archived, or that cannot be read. A record
// that names only closed, archived issues holds nothing, so its root is not worth its reads.
function isWaitedOn({ body }, archived, { repository, issues }) {
  if (!hasSupersedesRecord(body)) {
    return false;
  }
  const named = namedOriginals(body, repository);
  const listed = new Set(issues.map(({ number }) => number));
  const settled = (number) => !listed.has(number) && archived.get(number)?.state === "CLOSED";
  return named.length === 0 || !named.every(settled);
}

// Every archived root an issue still waits on, then each archived sub-issue of those roots and of
// their sub-issues in turn, because a delivery is judged together with its sub-issues. A root that is
// also a listed issue's sub-issue already has an issue record, but no item or pull request record, so
// it is read here like any other.
function readArchived(archived, context) {
  const pending = [...archived.values()].filter((entry) => isWaitedOn(entry, archived, context));
  const taken = new Set(pending);
  const shapes = [];
  const records = [];
  for (const entry of pending) {
    const shaped = readItem(entry, context);
    const record = issueRecord(shaped.content, context.repository, context.read);
    shapes.push(shaped);
    records.push(record);
    const added = archivedChildren(record, archived, context.repository).filter((child) => !taken.has(child));
    for (const child of added) {
      taken.add(child);
      pending.push(child);
    }
  }
  return { shapes, records };
}

// The records of the archived roots that the snapshot's own lists do not already hold.
function replacementRecords({ shapes, records }, context) {
  const { issues, pullRequests, repository, read, basePath, project } = context;
  const listed = new Set(issues.map(({ number }) => number));
  const taken = [...issues, ...records.filter(({ number }) => !listed.has(number))];
  const added = followSubIssues({ issues: taken, repository, read }).slice(issues.length);
  const known = new Set(pullRequests.map(({ number }) => number));
  const endpoint = `${basePath}/projectsV2/${project.number}/items`;
  return {
    items: shapes.map(({ item }) => item),
    issues: added,
    pullRequests: pullRequestRecords(shapes, { repository, read, endpoint }).filter(({ number }) => !known.has(number)),
  };
}

// The archived issues that a supersedes record names and that are closed. Such an original has no
// issue record and nothing left to close, so the plan must not hold it as unread.
function closedOriginals(archived, roots, repository) {
  const named = new Set(roots.flatMap(({ body }) => namedOriginals(body, repository)));
  return [...named].filter((number) => archived.get(number)?.state === "CLOSED").sort((a, b) => a - b);
}

// Returns the snapshot keys that the archived items add: `archivedReplacements` when an issue still
// waits on an archived root, and `archivedClosedOriginals` when a record names an archived
// closed issue. A snapshot with neither keeps its documented shape. `issues` and `pullRequests` are
// the snapshot's own, so no record repeats.
export function archivedKeys(context) {
  const { read, project, repository, issues } = context;
  const archived = archivedIssueItems(read, project.id, repository);
  const found = readArchived(archived, context);
  const keys = {};
  if (found.shapes.length > 0) {
    keys.archivedReplacements = replacementRecords(found, context);
  }
  const closed = closedOriginals(archived, [...issues, ...found.records], repository);
  if (closed.length > 0) {
    keys.archivedClosedOriginals = closed;
  }
  return keys;
}
