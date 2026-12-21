// The archived items read of the closure snapshot tests: its reply and the
// route that answers each page.
import { ok } from "./rest-shapes.mjs";
import { ARCHIVED_ITEMS_READ } from "../snapshot-archived-query.mjs";

// One Project item row as a node of the archived items read.
function archivedNode({ id, content }) {
  const { number, state, body, repository } = content;
  const issue = {
    number,
    state: state.toUpperCase(),
    body,
    repository: { nameWithOwner: repository.full_name },
  };
  return { fullDatabaseId: String(id), content: issue };
}

// The read's answer for one page of rows. A null cursor is the last page.
function archivedItemsReply(rows, { endCursor = null } = {}) {
  const pageInfo = { hasNextPage: endCursor !== null, endCursor };
  const items = { pageInfo, nodes: rows.map(archivedNode) };
  return ok({ data: { node: { items } } });
}

// Later pages are routed by their cursor.
function archivedItemsRoute(args) {
  const cursor = args.find((arg) => arg.startsWith("cursor="));
  return [ARCHIVED_ITEMS_READ, cursor].filter(Boolean).join(" ");
}

export { archivedItemsReply, archivedItemsRoute };
