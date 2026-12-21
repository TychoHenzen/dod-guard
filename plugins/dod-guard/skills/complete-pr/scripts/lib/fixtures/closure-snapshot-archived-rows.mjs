// The archived rows of the closure snapshot tests, and the routes that name
// them in the archived items read and answer each one by its item id.
import { renderCompletionRecord } from "../closure-records.mjs";
import { ENDPOINT } from "../closure-snapshot.test-support.mjs";
import { archivedItemsReply } from "./closure-snapshot-archived-items.mjs";
import {
  checkRunsReply,
  commitStatusReply,
  issueContent,
  ok,
  projectItem,
  pull,
} from "./rest-shapes.mjs";

const HEAD = "e4".repeat(20);
const MERGE = "f4".repeat(20);
const PULL = 24;
const ROOT = 40;
const ORIGINAL = 10;

const supersedes = (numbers) =>
  `## Implementation notes\n\n### supersedes\n\n` +
  `\`\`\`json\n[${numbers}]\n\`\`\`\n`;

const COMPLETION = renderCompletionRecord({
  pullRequest: PULL,
  mergeCommit: MERGE,
  trustedHeadSha: HEAD,
  requiredChecks: "pass",
  pendingRows: [],
});

function row(number, options, itemOptions = {}) {
  const closed = { state: "closed", stateReason: "completed", ...options };
  return projectItem({
    nodeId: `PVTI_t${number}`,
    databaseId: 1100 + number,
    content: issueContent(number, closed),
    status: "Done",
    ...itemOptions,
  });
}

// Names every row in the archived items read and answers each row in `read` by
// its item id.
function addArchived(routes, rows, read = rows) {
  routes[ENDPOINT.archivedItems] = archivedItemsReply(rows);
  for (const entry of read) {
    routes[ENDPOINT.item(2, entry.id)] = ok(entry);
  }
}

const undeliveredRoot = (originals) =>
  row(ROOT, { stateReason: "not_planned", body: supersedes(originals) });

// The completion evidence comment naming the delivery by pull request #24.
function recordDelivery(routes, number) {
  const comment = {
    id: 4000 + number,
    body: COMPLETION,
    author_association: "OWNER",
  };
  routes[ENDPOINT.comments(number)] = ok([[comment]]);
}

// Delivered by the merged pull request #24, with its completion evidence.
function deliveredRoot(routes, options = {}, itemOptions = {}) {
  recordDelivery(routes, ROOT);
  routes[ENDPOINT.checkRuns(HEAD)] = checkRunsReply(HEAD);
  routes[ENDPOINT.statuses(HEAD)] = commitStatusReply(HEAD);
  const linked = [pull(PULL, { sha: HEAD, mergeCommit: MERGE })];
  const content = { body: supersedes(ORIGINAL), comments: 1, ...options };
  return row(ROOT, content, { linked, ...itemOptions });
}

export {
  addArchived,
  deliveredRoot,
  ORIGINAL,
  recordDelivery,
  ROOT,
  row,
  supersedes,
  undeliveredRoot,
};
