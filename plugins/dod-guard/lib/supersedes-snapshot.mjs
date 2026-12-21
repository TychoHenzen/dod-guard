// The supersedes records of a whole snapshot. The closure plan and select-next
// both read them here, so they hold the same issues.
import { indexSnapshot } from "./closure-index.mjs";
import { supersedesRecords } from "./supersedes-record.mjs";

// The records of the listed issues, and of the archived replacement roots from
// `archivedReplacements`. A record that cannot be read is no error on an
// archived issue itself, so `errors` names listed issues only.
function snapshotSupersedes(snapshot, index) {
  const listed = supersedesRecords(index);
  const extra = snapshot?.archivedReplacements;
  if (!extra) {
    return listed;
  }
  const { items, issues } = extra;
  const own = indexSnapshot({ ...snapshot, items, issues, pullRequests: [] });
  const archived = supersedesRecords(own);
  return {
    roots: new Map([...listed.roots, ...archived.roots]),
    unreadable: new Map([...listed.unreadable, ...archived.unreadable]),
    errors: listed.errors,
  };
}

export { snapshotSupersedes };
