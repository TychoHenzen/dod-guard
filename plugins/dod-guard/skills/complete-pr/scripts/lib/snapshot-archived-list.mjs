// The archived Issue items of the linked Project. The REST items list leaves archived items out,
// whatever its `q` filter says (observed on live GitHub, 2026-12-21: none of the 1129 archived items
// of this repository's Project came back), so this one read-only GraphQL read names them. REST then
// reads each item the snapshot needs.
import { sameRepository } from "./project-reads.mjs";
import { ARCHIVED_ITEMS_READ, archivedItemsArgs } from "./snapshot-archived-query.mjs";
import { readFailure } from "./snapshot-failure.mjs";
import { readJson } from "./snapshot-runner.mjs";
import { isObject, positiveInteger } from "./snapshot-values.mjs";

function isPage(connection) {
  if (!(isObject(connection) && Array.isArray(connection.nodes))) {
    return false;
  }
  const { hasNextPage, endCursor } = connection.pageInfo ?? {};
  return hasNextPage === false || (hasNextPage === true && typeof endCursor === "string");
}

function readPage(read, projectId, cursor) {
  const answer = readJson(read, ARCHIVED_ITEMS_READ, archivedItemsArgs(projectId, cursor));
  const connection = answer?.data?.node?.items;
  if (!isPage(connection)) {
    throw readFailure(ARCHIVED_ITEMS_READ, "must include items nodes and pageInfo");
  }
  return connection;
}

// A pull request or draft item carries no issue fields here, and an issue of another repository is
// not part of this snapshot.
function issueEntry(node, repository) {
  const content = node?.content;
  if (!sameRepository(content?.repository?.nameWithOwner, repository)) {
    return null;
  }
  const databaseId = Number(node.fullDatabaseId);
  if (!(positiveInteger(databaseId) && positiveInteger(content.number))) {
    throw readFailure(ARCHIVED_ITEMS_READ, "every issue item must carry a fullDatabaseId and an issue number");
  }
  return { databaseId, number: content.number, state: content.state, body: content.body ?? "" };
}

function nextCursor({ hasNextPage, endCursor }) {
  if (hasNextPage) {
    return endCursor;
  }
  return null;
}

// The repository's archived issues, keyed by issue number.
export function archivedIssueItems(read, projectId, repository) {
  const entries = new Map();
  let cursor = null;
  do {
    const { nodes, pageInfo } = readPage(read, projectId, cursor);
    for (const node of nodes) {
      const entry = issueEntry(node, repository);
      if (entry !== null) {
        entries.set(entry.number, entry);
      }
    }
    cursor = nextCursor(pageInfo);
  } while (cursor !== null);
  return entries;
}
