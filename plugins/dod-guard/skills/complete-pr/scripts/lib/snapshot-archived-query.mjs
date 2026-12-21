// The one read-only GraphQL read that lists a Project's archived items. The reader and the runner
// that names a failed read both use it, so it sits apart from them.

export const ARCHIVED_ITEMS_READ = "graphql node.projectV2.items(archivedStates: ARCHIVED)";

const QUERY = [
  "query($project: ID!, $cursor: String) {",
  "node(id: $project) { ... on ProjectV2 {",
  "items(first: 100, after: $cursor, archivedStates: [ARCHIVED]) {",
  "pageInfo { hasNextPage endCursor }",
  "nodes { fullDatabaseId content { ... on Issue { number state body repository { nameWithOwner } } } }",
  "} } } }",
].join(" ");

const QUERY_ARG = `query=${QUERY}`;

export function isArchivedItemsRead(args) {
  return args[0] === "api" && args[1] === "graphql" && args.includes(QUERY_ARG);
}

// A null cursor reads the first page.
export function archivedItemsArgs(projectId, cursor) {
  const args = ["api", "graphql", "-f", QUERY_ARG, "-f", `project=${projectId}`];
  if (cursor === null) {
    return args;
  }
  return [...args, "-f", `cursor=${cursor}`];
}
