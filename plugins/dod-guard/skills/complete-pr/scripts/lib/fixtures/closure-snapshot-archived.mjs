// The items list departures of the closure snapshot tests: an archived issue
// left in the list, and a pull request item. The archived items that the
// archived items read names are in closure-snapshot-archived-routes.mjs.
import { issueContent, projectItem, pull } from "./rest-shapes.mjs";

const ARCHIVED_AT = "2026-10-01T09:30:00Z";
const ARCHIVED_ISSUE_NUMBER = 13;
const ARCHIVED_ITEM_ID = 1113;
const ARCHIVED_PULL_NUMBER = 24;
const ARCHIVED_REPLACEMENT_NUMBER = 40;
const ARCHIVED_HEAD = "e4".repeat(20);
const ARCHIVED_MERGE = "f4".repeat(20);
// PVTI_t13 is archived and is the only item that references issue #13 and pull
// request #24. No route answers #24's check reads, so any read made for it
// fails the build. PVTI_t11 carries an explicit null archived_at, and every
// other item has no archived_at key at all.
function archiveItems(pages) {
  pages.flat().find((item) => item.node_id === "PVTI_t11").archived_at = null;
  const archived = projectItem({
    nodeId: "PVTI_t13",
    databaseId: ARCHIVED_ITEM_ID,
    content: issueContent(ARCHIVED_ISSUE_NUMBER),
    status: "Done",
    linked: [
      pull(ARCHIVED_PULL_NUMBER, {
        sha: ARCHIVED_HEAD,
        mergeCommit: ARCHIVED_MERGE,
      }),
    ],
  });
  pages.at(-1).push({ ...archived, archived_at: ARCHIVED_AT });
}

// Project 2 item 273009693 as the live REST read returns it: content_type
// PullRequest and a content with no repository or repository_url key. Its
// Repository field still names the repository.
function addPullRequestItem(pages) {
  const item = projectItem({
    nodeId: "PVTI_pr",
    databaseId: 1114,
    content: issueContent(946),
    status: "Done",
  });
  item.content_type = "PullRequest";
  item.content = { number: 946, title: "Pull request 946", state: "closed" };
  pages.at(-1).push(item);
}

export {
  ARCHIVED_ISSUE_NUMBER,
  ARCHIVED_PULL_NUMBER,
  ARCHIVED_REPLACEMENT_NUMBER,
  addPullRequestItem,
  archiveItems,
};
