// The route departures for archived items: the archived items read names them,
// and each one the builder needs is then read by its item id. An archived item
// with no item route here fails the build if it is read.
import { renderCompletionRecord } from "../closure-records.mjs";
import { archivedItemsReply, ENDPOINT } from "../closure-snapshot.test-support.mjs";
import {
  checkRunsReply,
  commitStatusReply,
  issueContent,
  ok,
  projectItem,
  pull,
  REPO_URL,
} from "./rest-shapes.mjs";

const HEAD = "e4".repeat(20);
const MERGE = "f4".repeat(20);
const PULL = 24;
const ROOT = 40;
const CHILD = 41;
const ORIGINAL = 10;
const GONE_ORIGINAL = 50;
const LIVE_PARENT = 12;

const supersedes = (number) => `## Implementation notes\n\n### supersedes\n\n\`\`\`json\n[${number}]\n\`\`\`\n`;

const COMPLETION = renderCompletionRecord({
  pullRequest: PULL,
  mergeCommit: MERGE,
  trustedHeadSha: HEAD,
  requiredChecks: "pass",
  pendingRows: [],
});

function row(number, options, itemOptions = {}) {
  const content = issueContent(number, { state: "closed", stateReason: "completed", ...options });
  return projectItem({ nodeId: `PVTI_t${number}`, databaseId: 1100 + number, content, status: "Done", ...itemOptions });
}

// Names every row in the archived items read and answers each row in `read` by its item id.
function addArchived(routes, rows, read = rows) {
  routes[ENDPOINT.archivedItems] = archivedItemsReply(rows);
  for (const entry of read) {
    routes[ENDPOINT.item(2, entry.id)] = ok(entry);
  }
}

const undeliveredRoot = (original) => row(ROOT, { stateReason: "not_planned", body: supersedes(original) });

// The completion evidence comment naming the delivery by pull request #24.
function recordDelivery(routes, number) {
  routes[ENDPOINT.comments(number)] = ok([[{ id: 4000 + number, body: COMPLETION, author_association: "OWNER" }]]);
}

// Delivered by the merged pull request #24, with its completion evidence.
function deliveredRoot(routes, options = {}, itemOptions = {}) {
  recordDelivery(routes, ROOT);
  routes[ENDPOINT.checkRuns(HEAD)] = checkRunsReply(HEAD);
  routes[ENDPOINT.statuses(HEAD)] = commitStatusReply(HEAD);
  const linked = [pull(PULL, { sha: HEAD, mergeCommit: MERGE })];
  return row(ROOT, { body: supersedes(ORIGINAL), comments: 1, ...options }, { linked, ...itemOptions });
}

const ARCHIVED_ROUTE_VARIANTS = {
  // Archived #13 carries no supersedes record, so no item route answers it.
  archived: (routes) => addArchived(routes, [row(13, {})], []),
  // Archived root #40 was closed as not planned and names #10.
  "archived-replacement": (routes) => {
    const root = undeliveredRoot(ORIGINAL);
    addArchived(routes, [row(13, {}), root], [root]);
  },
  // Root #40 and its sub-issue #41 were delivered and then archived.
  "archived-delivered": (routes) => {
    routes[ENDPOINT.subIssues(ROOT)] = ok([[{ number: CHILD, repository_url: REPO_URL }]]);
    const root = deliveredRoot(routes, { subIssues: 1 });
    recordDelivery(routes, CHILD);
    addArchived(routes, [root, row(CHILD, { parent: ROOT, comments: 1 }, { parent: ROOT })]);
  },
  // Delivered, archived root #40 is a sub-issue of listed #12, so it has an issue
  // record in the snapshot's own list and only its item is archived.
  "archived-under-live-parent": (routes, pages) => {
    pages.flat().find((item) => item.node_id === "PVTI_t12").content.sub_issues_summary.total = 1;
    routes[ENDPOINT.values(2)] = ok(pages);
    routes[ENDPOINT.subIssues(LIVE_PARENT)] = ok([[{ number: ROOT, repository_url: REPO_URL }]]);
    const root = deliveredRoot(routes, { parent: LIVE_PARENT }, { parent: LIVE_PARENT });
    routes[`repos/TychoHenzen/dod-guard/issues/${ROOT}`] = ok(root.content);
    addArchived(routes, [root]);
  },
  // Original #50 was closed and archived, as was its only replacement, so
  // nothing waits on the replacement and no item route answers it.
  "archived-original": (routes) => addArchived(routes, [row(GONE_ORIGINAL, {}), undeliveredRoot(GONE_ORIGINAL)], []),
  // An archived replacement names open #10 and the closed, archived #50.
  "archived-both-originals": (routes) => {
    const root = undeliveredRoot(`${ORIGINAL}, ${GONE_ORIGINAL}`);
    addArchived(routes, [row(GONE_ORIGINAL, {}), root], [root]);
  },
  // Listed #11 is a replacement of the closed, archived #50.
  "listed-root-archived-original": (routes, pages) => {
    pages.flat().find((item) => item.node_id === "PVTI_t11").content.body = supersedes(GONE_ORIGINAL);
    routes[ENDPOINT.values(2)] = ok(pages);
    addArchived(routes, [row(GONE_ORIGINAL, {})], []);
  },
  // Two pages, and an issue of another repository that reuses #40's number.
  "archived-pages": (routes) => {
    const foreign = row(ROOT, { repo: "TychoHenzen/DeepSeekCustom", body: supersedes(ORIGINAL) });
    const root = undeliveredRoot(ORIGINAL);
    routes[ENDPOINT.archivedItems] = archivedItemsReply([foreign], { endCursor: "page-2" });
    routes[`${ENDPOINT.archivedItems} cursor=page-2`] = archivedItemsReply([root]);
    routes[ENDPOINT.item(2, root.id)] = ok(root);
  },
  "archived-listing-failure": (routes) => {
    routes[ENDPOINT.archivedItems] = ok({ data: { node: null } });
  },
};

export { ARCHIVED_ROUTE_VARIANTS };
