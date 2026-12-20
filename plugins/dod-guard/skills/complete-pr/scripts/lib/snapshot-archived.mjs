import { hasSupersedesRecord } from "../../../../lib/supersedes-record.mjs";
import { sameRepository } from "./project-reads.mjs";
import { issueRecord } from "./snapshot-issues.mjs";
import { isArchivedItem, isPullRequestItem, shapeItem } from "./snapshot-items.mjs";
import { pullRequestRecords } from "./snapshot-pulls.mjs";
import { followSubIssues } from "./snapshot-subissues.mjs";

// An archived replacement is still a root that its original waits on: the Project's auto-archive
// workflow archives a root without anyone choosing to, and an archived root that was never delivered
// must keep its original open. The snapshot's own items, issues and pullRequests still leave every
// archived item out, so the helper never closes, repairs or reports an archived issue. The records an
// archived root's delivery is judged from go under `archivedReplacements` instead, and the plan reads
// them only to judge those roots.

function isReplacementRoot(raw) {
  return typeof raw.content?.body === "string" && hasSupersedesRecord(raw.content.body);
}

function targetIssue(raw, { fieldIds, endpoint, repository }) {
  const shaped = shapeItem(raw, fieldIds, endpoint);
  if (shaped.item.contentType === "Issue" && sameRepository(shaped.item.repository, repository)) {
    return shaped;
  }
  return null;
}

// The archived rows of one record's sub-issues that belong to the repository.
function childRows(record, archived, repository) {
  return record.children
    .filter((child) => sameRepository(child.repository, repository))
    .map((child) => archived.find((row) => row.content?.number === child.number))
    .filter((raw) => raw !== undefined);
}

// Every archived root that carries a supersedes record, then each archived sub-issue of those roots
// and of their sub-issues in turn, because a delivery is judged together with its sub-issues.
function archivedShapes(archived, context, issues) {
  const known = new Set(issues.map(({ number }) => number));
  const shapes = [];
  const records = [];
  const take = (raw) => {
    const shaped = targetIssue(raw, context);
    if (shaped === null || known.has(shaped.item.content.number)) {
      return;
    }
    known.add(shaped.item.content.number);
    shapes.push(shaped);
    records.push(issueRecord(shaped.content, context.repository, context.read));
  };
  archived.filter(isReplacementRoot).forEach(take);
  for (const record of records) {
    childRows(record, archived, context.repository).forEach(take);
  }
  return { shapes, records };
}

// Returns the snapshot key that holds the records of the archived replacement roots, or an empty
// object when no archived item carries a supersedes record, so a snapshot without one keeps its
// documented shape. `issues` and `pullRequests` are the snapshot's own, so no record repeats.
export function archivedReplacements({ rows, fields, endpoint, repository, issues, pullRequests, read }) {
  const archived = rows.filter((raw) => isArchivedItem(raw) && !isPullRequestItem(raw));
  const context = { fieldIds: fields.fieldIds, endpoint, repository, read };
  const { shapes, records } = archivedShapes(archived, context, issues);
  if (shapes.length === 0) {
    return {};
  }
  const taken = [...issues, ...records];
  const followed = followSubIssues({ issues: taken, repository, read }).slice(taken.length);
  const known = new Set(pullRequests.map(({ number }) => number));
  return {
    archivedReplacements: {
      items: shapes.map(({ item }) => item),
      issues: [...records, ...followed],
      pullRequests: pullRequestRecords(shapes, { repository, read, endpoint }).filter(
        ({ number }) => !known.has(number),
      ),
    },
  };
}
