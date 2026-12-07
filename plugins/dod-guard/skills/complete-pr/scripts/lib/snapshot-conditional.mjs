// Conditional GitHub reads for the closure snapshot. Every REST GET goes out with the ETag of the answer
// GitHub last gave for that URL, and GitHub answers 304 Not Modified when the resource still matches
// it. A 304 is not charged to the primary rate limit, and the stored answer it confirms is exactly what
// an unconditional read would have returned at that moment, so the snapshot spends a call only on what
// changed and never reads stale data. Calls of any other shape, such as the GraphQL read and every
// write, go to gh unchanged.
// biome-ignore lint/correctness/noNodejsModules: The runner starts gh through Node's spawnSync.
import { spawnSync } from "node:child_process";
import { acceptedResult, runGh, spawnGh } from "./gh-runner.mjs";
import { cacheDirectory, etagStore } from "./snapshot-etag-store.mjs";

const PAGED = ["api", "--paginate", "--slurp"];
const NOT_MODIFIED = 304;
// GitHub's page size when a URL names none.
const DEFAULT_PAGE_SIZE = 30;

const isEndpoint = (arg) => typeof arg === "string" && !arg.startsWith("-") && arg !== "graphql";

// The reads this runner answers itself: one plain REST GET, or every page of one.
function readOf(args) {
  if (args.length === 2 && args[0] === "api" && isEndpoint(args[1])) {
    return { endpoint: args[1], paged: false };
  }
  if (args.length === PAGED.length + 1 && PAGED.every((arg, index) => args[index] === arg) && isEndpoint(args[3])) {
    return { endpoint: args[3], paged: true };
  }
  return null;
}

// gh api --include prints the status line and the headers, a blank line, then the body. A gh that never
// reached GitHub prints none of it, and its status reads as NaN.
function parseIncluded(stdout) {
  const blank = /\r?\n\r?\n/u.exec(stdout);
  const head = blank ? stdout.slice(0, blank.index) : stdout;
  const body = blank ? stdout.slice(blank.index + blank[0].length) : "";
  const [statusLine = "", ...lines] = head.split(/\r?\n/u);
  const headers = new Map();
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
    }
  }
  return { status: Number(/^HTTP\/[\d.]+ (\d{3})\b/u.exec(statusLine)?.[1] ?? Number.NaN), headers, body };
}

function nextLink(link) {
  return /<([^>]+)>;\s*rel="next"/u.exec(link ?? "")?.[1] ?? null;
}

// One page, asked for with its stored ETag unless `fresh`. A 304 answers the stored page; a 2xx answer
// is stored for next time; any other answer comes back as gh gave it, so a 404 still reads as absence
// and a passing failure is still tried again by the snapshot's own retry.
function readPage(url, { store, spawn, requests }, fresh = false) {
  const stored = fresh ? null : store.read(url);
  const conditional = stored ? ["--header", `If-None-Match: ${stored.etag}`] : [];
  const result = spawnGh(["api", "--include", ...conditional, url], spawn);
  const answer = parseIncluded(String(result.stdout ?? ""));
  if (stored && answer.status === NOT_MODIFIED) {
    requests.notModified += 1;
    return { ok: true, body: stored.body, next: stored.next, stored: true };
  }
  if (Number.isFinite(answer.status)) {
    requests.charged += 1;
  }
  if (result.status === 0 && answer.status >= 200 && answer.status < 300) {
    const next = nextLink(answer.headers.get("link"));
    const etag = answer.headers.get("etag");
    if (etag) {
      store.write({ url, etag, next, body: answer.body });
    }
    return { ok: true, body: answer.body, next, stored: false };
  }
  return { ok: false, result: { ...result, stdout: answer.body } };
}

function pageSize(url) {
  const size = Number(new URL(url, "https://api.github.com/").searchParams.get("per_page"));
  return Number.isInteger(size) && size > 0 ? size : DEFAULT_PAGE_SIZE;
}

// A list page is full when it holds a whole page of entries: an array of them, or an object whose list
// is, as the check runs and commit statuses pages are.
function isFull(body, url) {
  const page = JSON.parse(body);
  const lists = Array.isArray(page) ? [page] : Object.values(page ?? {}).filter(Array.isArray);
  return lists.some((list) => list.length >= pageSize(url));
}

// gh's own paging, as the snapshot read before conditional reads, charged once per page it returned.
function pagedByGh(endpoint, { spawn, requests }) {
  const result = spawnGh([...PAGED, endpoint], spawn);
  if (result.status === 0) {
    try {
      requests.charged += JSON.parse(result.stdout).length;
    } catch {
      requests.charged += 1;
    }
  }
  return result;
}

// Every page of a list, in the shape gh --paginate --slurp prints: one entry per page. A 304 carries no
// Link header, so an unchanged page follows the next link stored with it. An unchanged page stored as
// the last one may have gained a next page since, when it was full, so that page is read again in full.
// A later page whose stored link no longer reads is left to gh's own paging from the start.
function readList(endpoint, context) {
  const pages = [];
  let url = endpoint;
  while (url !== null) {
    let page = readPage(url, context);
    if (page.ok && page.stored && page.next === null && isFull(page.body, url)) {
      page = readPage(url, context, true);
    }
    if (!page.ok) {
      return pages.length === 0 ? page.result : pagedByGh(endpoint, context);
    }
    pages.push(JSON.parse(page.body));
    url = page.next;
  }
  return { status: 0, stdout: JSON.stringify(pages), stderr: "" };
}

function respond(read, context) {
  if (read.paged) {
    return readList(read.endpoint, context);
  }
  const page = readPage(read.endpoint, context);
  return page.ok ? { status: 0, stdout: page.body, stderr: "" } : page.result;
}

// A gh runner in gh-runner's convention that makes the snapshot's reads conditional. `requests` counts
// what GitHub answered: `charged` reads its primary rate limit counted and `notModified` ones it did not.
// Calls it passes through to gh are counted in `passedThrough`.
export function conditionalRunner({ directory, spawn = spawnSync, now = Date.now }) {
  const store = etagStore(directory, { now });
  store.prune();
  const requests = { charged: 0, notModified: 0, passedThrough: 0 };
  const context = { store, spawn, requests };
  const runner = (args, acceptedExitCodes = [0]) => {
    const read = readOf(args);
    if (read === null) {
      requests.passedThrough += 1;
      return runGh(args, acceptedExitCodes, spawn);
    }
    return acceptedResult(respond(read, context), acceptedExitCodes);
  };
  runner.requests = requests;
  return runner;
}

// The runner the snapshot command uses: conditional reads through the shared store, or plain gh when
// DOD_GUARD_GITHUB_CACHE is "off".
export function snapshotRunner(env) {
  const directory = cacheDirectory(env);
  return directory === null ? runGh : conditionalRunner({ directory });
}
