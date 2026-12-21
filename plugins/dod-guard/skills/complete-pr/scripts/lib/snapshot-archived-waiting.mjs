// Which archived issues the closure plan can still ask about.
import { hasSupersedesRecord, namedOriginals } from "../../../../lib/supersedes-record.mjs";

const isArchivedClosed = (archived, number) => archived.get(number)?.state === "CLOSED";

// Whether any rule can still ask about this archived item's delivery: it carries a
// supersedes record that names an issue which is listed or not closed and archived,
// or that cannot be read. A record that names only closed, archived issues holds
// nothing, so its root is not worth its reads.
export function isWaitedOn({ body }, archived, { repository, issues }) {
  if (!hasSupersedesRecord(body)) {
    return false;
  }
  const named = namedOriginals(body, repository);
  const listed = new Set(issues.map(({ number }) => number));
  const settled = (number) => !listed.has(number) && isArchivedClosed(archived, number);
  return named.length === 0 || !named.every(settled);
}

// The archived issues that a supersedes record names and that are closed. Such an
// original has no issue record and nothing left to close, so the plan must not hold
// it as unread.
export function closedOriginals(archived, roots, repository) {
  const named = new Set(roots.flatMap(({ body }) => namedOriginals(body, repository)));
  return [...named].filter((number) => isArchivedClosed(archived, number)).sort((a, b) => a - b);
}
