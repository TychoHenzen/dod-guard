// The Project item pages and the one-value departures shared by the closure
// snapshot test files. The pages are split by concern across closure-snapshot-
// base, -departures, -archived and -edits; this file composes the variants.
// The routes that serve these pages are in closure-snapshot-routes.mjs.
import { linkedProjectNode } from "../closure-snapshot.test-support.mjs";
import {
  CHECKS,
  COMMENT_BODY,
  EPIC_BODY,
  HEAD,
  MERGE,
  valuePages,
} from "./closure-snapshot-base.mjs";
import {
  ARCHIVED_ISSUE_NUMBER,
  ARCHIVED_PULL_NUMBER,
  ARCHIVED_REPLACEMENT_NUMBER,
  addPullRequestItem,
  archiveItems,
  archiveReplacement,
} from "./closure-snapshot-archived.mjs";
import {
  DEPARTURES,
  REJECTED_NAMES,
} from "./closure-snapshot-departures.mjs";
import { setStatus, withoutKey } from "./closure-snapshot-edits.mjs";

// The repository's explicit links. Project 3 is closed, so it is dropped before
// counting and never read.
// The linked-Project answer for items pages: one open Project whose count is
// the rows served, and a closed one.
function linkedFor(pages) {
  return [
    linkedProjectNode(2, { itemCount: pages.flat().length }),
    linkedProjectNode(3, { closed: true }),
  ];
}

// Issue #12 reports one blocker, so the builder must read its blocked_by list.
function blockedOnTwelve(pages) {
  const entry = pages.flat().find((item) => item.node_id === "PVTI_t12");
  entry.content.issue_dependencies_summary = {
    blocked_by: 1,
    total_blocked_by: 1,
    blocking: 0,
    total_blocking: 0,
  };
}

// Variants that change the item pages themselves, before any route serializes
// them.
const PAGE_VARIANTS = {
  ...DEPARTURES,
  blocked: blockedOnTwelve,
  "blocked-failure": blockedOnTwelve,
  "contradictory-status": (pages) => {
    setStatus(pages, "PVTI_t11", {
      id: "opt-done",
      name: { raw: "Done", html: "Todo" },
    });
  },
  "blank-status": (pages) => {
    setStatus(pages, "PVTI_t11", {
      id: "opt-done",
      name: { raw: "", html: "" },
    });
  },
  "absent-parent-url": (pages) => {
    withoutKey(pages, "PVTI_t10", "parent_issue_url");
  },
  "missing-body": (pages) => {
    withoutKey(pages, "PVTI_t11", "body");
  },
  archived: archiveItems,
  "archived-replacement": archiveReplacement,
  "pull-request-item": addPullRequestItem,
};

export {
  ARCHIVED_ISSUE_NUMBER,
  ARCHIVED_PULL_NUMBER,
  ARCHIVED_REPLACEMENT_NUMBER,
  CHECKS,
  COMMENT_BODY,
  EPIC_BODY,
  HEAD,
  linkedFor,
  MERGE,
  PAGE_VARIANTS,
  REJECTED_NAMES,
  valuePages,
};
