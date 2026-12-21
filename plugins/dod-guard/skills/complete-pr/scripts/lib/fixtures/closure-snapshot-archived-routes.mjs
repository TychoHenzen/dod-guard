// The route departures for archived items. An archived item with no item route
// here fails the build if it is read.
import { ENDPOINT } from "../closure-snapshot.test-support.mjs";
import { archivedItemsReply } from "./closure-snapshot-archived-items.mjs";
import {
  addArchived,
  deliveredRoot,
  ORIGINAL,
  recordDelivery,
  ROOT,
  row,
  supersedes,
  undeliveredRoot,
} from "./closure-snapshot-archived-rows.mjs";
import { ok, REPO, REPO_URL } from "./rest-shapes.mjs";

const CHILD = 41;
const GONE_ORIGINAL = 50;
const LIVE_PARENT = 12;
const subIssue = (number) => ok([[{ number, repository_url: REPO_URL }]]);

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
    routes[ENDPOINT.subIssues(ROOT)] = subIssue(CHILD);
    const root = deliveredRoot(routes, { subIssues: 1 });
    recordDelivery(routes, CHILD);
    const content = { parent: ROOT, comments: 1 };
    addArchived(routes, [root, row(CHILD, content, { parent: ROOT })]);
  },
  // Delivered, archived root #40 is a sub-issue of listed #12, so it has an
  // issue record in the snapshot's own list and only its item is archived.
  "archived-under-live-parent": (routes, pages) => {
    const parent = pages.flat().find((item) => item.node_id === "PVTI_t12");
    parent.content.sub_issues_summary.total = 1;
    routes[ENDPOINT.values(2)] = ok(pages);
    routes[ENDPOINT.subIssues(LIVE_PARENT)] = subIssue(ROOT);
    const under = { parent: LIVE_PARENT };
    const root = deliveredRoot(routes, under, under);
    routes[`repos/${REPO}/issues/${ROOT}`] = ok(root.content);
    addArchived(routes, [root]);
  },
  // Original #50 was closed and archived, as was its only replacement, so
  // nothing waits on the replacement and no item route answers it.
  "archived-original": (routes) => {
    const rows = [row(GONE_ORIGINAL, {}), undeliveredRoot(GONE_ORIGINAL)];
    addArchived(routes, rows, []);
  },
  // An archived replacement names open #10 and the closed, archived #50.
  "archived-both-originals": (routes) => {
    const root = undeliveredRoot(`${ORIGINAL}, ${GONE_ORIGINAL}`);
    addArchived(routes, [row(GONE_ORIGINAL, {}), root], [root]);
  },
  // Listed #11 is a replacement of the closed, archived #50.
  "listed-root-archived-original": (routes, pages) => {
    const listed = pages.flat().find((item) => item.node_id === "PVTI_t11");
    listed.content.body = supersedes(GONE_ORIGINAL);
    routes[ENDPOINT.values(2)] = ok(pages);
    addArchived(routes, [row(GONE_ORIGINAL, {})], []);
  },
  // Two pages, and an issue of another repository that reuses #40's number.
  "archived-pages": (routes) => {
    const repo = "TychoHenzen/DeepSeekCustom";
    const foreign = row(ROOT, { repo, body: supersedes(ORIGINAL) });
    const root = undeliveredRoot(ORIGINAL);
    const second = `${ENDPOINT.archivedItems} cursor=page-2`;
    routes[ENDPOINT.archivedItems] = archivedItemsReply([foreign], {
      endCursor: "page-2",
    });
    routes[second] = archivedItemsReply([root]);
    routes[ENDPOINT.item(2, root.id)] = ok(root);
  },
  "archived-listing-failure": (routes) => {
    routes[ENDPOINT.archivedItems] = ok({ data: { node: null } });
  },
};

export { ARCHIVED_ROUTE_VARIANTS };
