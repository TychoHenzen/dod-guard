// The healthy route table for the closure snapshot tests, and the
// one-departure variants of it. The pages those routes serve are in
// closure-snapshot-pages.mjs.
import { buildClosureSnapshot } from "../closure-snapshot.mjs";
import {
  ENDPOINT,
  fakeRest,
  linkedProjectNode,
  linkedProjectsReply,
  NOT_FOUND,
  SERVER_ERROR,
} from "../closure-snapshot.test-support.mjs";
import { archivedItemsReply } from "./closure-snapshot-archived-items.mjs";
import { ARCHIVED_ROUTE_VARIANTS } from "./closure-snapshot-archived-routes.mjs";
import {
  BASE_SHA,
  checkRunsReply,
  commitStatusReply,
  fieldPages,
  FOREIGN,
  ok,
  REPO,
  REPO_URL,
} from "./rest-shapes.mjs";
import {
  COMMENT_BODY,
  HEAD,
  linkedFor,
  PAGE_VARIANTS,
  valuePages,
} from "./closure-snapshot-pages.mjs";

const COMMENT = { id: 9001, body: COMMENT_BODY, author_association: "OWNER" };
const OWN_BRANCH ="codex/10-example";
const OPEN_BLOCKER = { number: 250, state: "open", repository_url: REPO_URL };
const branch = (name) => ({ ref: `refs/heads/${name}` });

// One open pull request from the given repository onto the own branch.
function pullFrom(repository) {
  const head = { ref: OWN_BRANCH, repo: { full_name: repository } };
  return ok([[{ number: 31, head }]]);
}

// The branch and open pull request reads of a repository with no codex
// branch, for route tables that do not exercise the branch list.
function emptyBranchRoutes() {
  return { [ENDPOINT.branches]: ok([[]]), [ENDPOINT.openPulls]: ok([[]]) };
}

function healthyRoutes(pages) {
  return {
    [ENDPOINT.repository]: ok({ full_name: REPO, default_branch: "master" }),
    [ENDPOINT.linkedProjects]: linkedProjectsReply(linkedFor(pages)),
    [ENDPOINT.fields(2)]: ok(fieldPages()),
    [ENDPOINT.archivedItems]: archivedItemsReply([]),
    [ENDPOINT.values(2)]: ok(pages),
    [ENDPOINT.subIssues(10)]: ok([
      [
        { number: 11, repository_url: REPO_URL },
        { number: 12, repository_url: REPO_URL },
      ],
    ]),
    [ENDPOINT.comments(10)]: ok([[COMMENT]]),
    [ENDPOINT.branches]: ok([[branch(OWN_BRANCH), branch("codex/11-stalled")]]),
    [ENDPOINT.openPulls]: pullFrom(REPO),
    [ENDPOINT.protection]: ok({ contexts: ["build-test", "lint"] }),
    [ENDPOINT.history(BASE_SHA)]: ok([]),
    [ENDPOINT.checkRuns(HEAD[21])]: checkRunsReply(HEAD[21]),
    [ENDPOINT.statuses(HEAD[21])]: commitStatusReply(HEAD[21]),
    [ENDPOINT.checkRuns(HEAD[23])]: checkRunsReply(HEAD[23]),
    [ENDPOINT.statuses(HEAD[23])]: commitStatusReply(HEAD[23]),
  };
}

// Variants that change a route after the healthy table is built.
const ROUTE_VARIANTS = {
  ...ARCHIVED_ROUTE_VARIANTS,
  repository: (routes) => {
    routes[ENDPOINT.repository] = SERVER_ERROR;
  },
  items: (routes) => {
    routes[ENDPOINT.values(2)] = SERVER_ERROR;
  },
  "non-object-item": (routes, pages) => {
    const rows = [[...pages[0], "not an item"], pages[1]];
    routes[ENDPOINT.values(2)] = ok(rows);
    routes[ENDPOINT.linkedProjects] = linkedProjectsReply(linkedFor(rows));
  },
  // The second items page is lost, as in the short reads seen during #982;
  // the Project count still names every item.
  "short-items-page": (routes, pages) => {
    routes[ENDPOINT.values(2)] = ok([pages[0]]);
  },
  "missing-page": (routes, pages) => {
    routes[ENDPOINT.values(2)] = ok([pages[0], { message: "Not Found" }]);
  },
  "no-parent-field": (routes) => {
    routes[ENDPOINT.fields(2)] = ok(fieldPages({ withParent: false }));
  },
  // The repository's items may sit in a Project, but without an open explicit
  // link it has none.
  "no-linked-project": (routes) => {
    routes[ENDPOINT.linkedProjects] = linkedProjectsReply([
      linkedProjectNode(3, { closed: true }),
    ]);
  },
  "two-linked-projects": (routes, pages) => {
    routes[ENDPOINT.linkedProjects] = linkedProjectsReply([
      ...linkedFor(pages),
      linkedProjectNode(4),
    ]);
  },
  "protection-failure": (routes) => {
    routes[ENDPOINT.protection] = SERVER_ERROR;
  },
  "check-runs-failure": (routes) => {
    routes[ENDPOINT.checkRuns(HEAD[21])] = SERVER_ERROR;
  },
  "status-failure": (routes) => {
    routes[ENDPOINT.statuses(HEAD[21])] = SERVER_ERROR;
  },
  "no-protection": (routes) => {
    routes[ENDPOINT.protection] = NOT_FOUND;
  },
  blocked: (routes) => {
    routes[ENDPOINT.blockedBy(12)] = ok([[OPEN_BLOCKER]]);
  },
  "blocked-failure": (routes) => {
    routes[ENDPOINT.blockedBy(12)] = SERVER_ERROR;
  },
  "branches-failure": (routes) => {
    routes[ENDPOINT.branches] = SERVER_ERROR;
  },
  "open-pulls-failure": (routes) => {
    routes[ENDPOINT.openPulls] = SERVER_ERROR;
  },
  "bad-branch-ref": (routes) => {
    routes[ENDPOINT.branches] = ok([[{ ref: OWN_BRANCH }]]);
  },
  "bad-open-pull": (routes) => {
    routes[ENDPOINT.openPulls] = ok([[{ number: 31, head: {} }]]);
  },
  "no-branches": (routes) => {
    routes[ENDPOINT.branches] = ok([[]]);
  },
  // A fork pull request reusing the branch name is not the branch's own.
  "fork-pull": (routes) => {
    routes[ENDPOINT.openPulls] = pullFrom(FOREIGN);
  },
};

// The healthy fixture, or one deliberate departure named by variant.
function fixtureRoutes(variant = "healthy") {
  const pages = valuePages();
  // Mutations must run before the routes below call ok(), which serializes its
  // value at that moment.
  PAGE_VARIANTS[variant]?.(pages);
  const routes = healthyRoutes(pages);
  ROUTE_VARIANTS[variant]?.(routes, pages);
  return routes;
}

function build(routes) {
  return buildClosureSnapshot({
    repository: REPO,
    runner: fakeRest(routes).runner,
  });
}

// Returns the error a build throws, or null when the build succeeds.
function buildFailure(routes) {
  try {
    build(routes);
  } catch (error) {
    return error;
  }
  return null;
}

export { build, buildFailure, emptyBranchRoutes, fixtureRoutes };
