// Every page of one REST list for the closure snapshot's runner (snapshot-conditional.mjs), read page by
// page with conditional reads and printed the way gh --paginate --slurp prints it: one entry per page.
import { spawnGh } from "./gh-spawn.mjs";
import { readPage } from "./snapshot-conditional-page.mjs";

export const PAGED = ["api", "--paginate", "--slurp"];
// GitHub's page size when a URL names none.
const DEFAULT_PAGE_SIZE = 30;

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

// An unchanged page stored as the last one may have gained a next page since, when it was full, because
// an entry added past it leaves that page itself unchanged. Such a page is read again in full.
function readListPage(url, context) {
  const page = readPage(url, context);
  const mayHaveGrown = page.ok && page.stored && page.next === null && isFull(page.body, url);
  return mayHaveGrown ? readPage(url, context, true) : page;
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

// A 304 carries no Link header, so an unchanged page follows the next link stored with it. A later page
// whose stored link no longer reads leaves the whole list to gh's own paging from the start.
export function readList(endpoint, context) {
  const pages = [];
  let url = endpoint;
  while (url !== null) {
    const page = readListPage(url, context);
    if (!page.ok) {
      return pages.length === 0 ? page.result : pagedByGh(endpoint, context);
    }
    pages.push(JSON.parse(page.body));
    url = page.next;
  }
  return { status: 0, stdout: JSON.stringify(pages), stderr: "" };
}
