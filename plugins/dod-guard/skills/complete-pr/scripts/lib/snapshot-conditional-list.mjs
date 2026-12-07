// Every page of one REST list for the closure snapshot's runner (snapshot-conditional.mjs), read page by
// page with conditional reads and printed the way gh --paginate --slurp prints it: one entry per page.
import { readPage } from "./snapshot-conditional-page.mjs";

export const PAGED = ["api", "--paginate", "--slurp"];
// GitHub's page size when a URL names none.
const DEFAULT_PAGE_SIZE = 30;

// ASSUMPTION: a full page holds exactly per_page entries, so no endpoint the snapshot reads caps per_page
// below the 100 it asks for. GitHub documents 100 as the cap, and write-off's Project returned 98 items on
// one page on 2026-12-07. A lower cap would make a full last page look partial and hide a page added past it.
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
function readListPage(url, context, fresh) {
  const page = readPage(url, context, fresh);
  const mayHaveGrown = page.ok && page.stored && page.next === null && isFull(page.body, url);
  return mayHaveGrown ? readPage(url, context, true) : page;
}

// A 304 carries no Link header, so an unchanged page follows the next link stored with it. When a later
// page fails, its stored link may no longer read, so the whole list is read once more in full. That read
// stores every page with the links GitHub gives now, so the next snapshot follows working links again.
export function readList(endpoint, context, fresh = false) {
  const pages = [];
  let url = endpoint;
  while (url !== null) {
    const page = readListPage(url, context, fresh);
    if (!page.ok) {
      return pages.length === 0 || fresh ? page.result : readList(endpoint, context, true);
    }
    pages.push(JSON.parse(page.body));
    url = page.next;
  }
  return { status: 0, stdout: JSON.stringify(pages), stderr: "" };
}
