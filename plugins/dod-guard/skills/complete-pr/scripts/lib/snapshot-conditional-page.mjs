// One conditional page read for the closure snapshot's runner (snapshot-conditional.mjs). The read goes
// out with the ETag GitHub last answered for its URL, and a 304 Not Modified, which the primary rate
// limit does not charge, answers with the stored page it confirms.
import { spawnGh } from "./gh-spawn.mjs";

const NOT_MODIFIED = 304;
const SUCCESS = { from: 200, below: 300 };
const BLANK_LINE = /\r?\n\r?\n/u;
const LINE_BREAK = /\r?\n/u;
const STATUS_LINE = /^HTTP\/[\d.]+ (\d{3})\b/u;
const NEXT_LINK = /<([^>]+)>;\s*rel="next"/u;

function headersOf(lines) {
  const headers = new Map();
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
    }
  }
  return headers;
}

// gh api --include prints the status line and the headers, a blank line, then the body. A gh that never
// reached GitHub prints none of it, and its status reads as NaN.
function parseIncluded(stdout) {
  const blank = BLANK_LINE.exec(stdout);
  const head = blank ? stdout.slice(0, blank.index) : stdout;
  const body = blank ? stdout.slice(blank.index + blank[0].length) : "";
  const [statusLine = "", ...lines] = head.split(LINE_BREAK);
  return { status: Number(STATUS_LINE.exec(statusLine)?.[1] ?? Number.NaN), headers: headersOf(lines), body };
}

function ask(url, stored, spawn) {
  const conditional = stored ? ["--header", `If-None-Match: ${stored.etag}`] : [];
  const result = spawnGh(["api", "--include", ...conditional, url], spawn);
  return { result, answer: parseIncluded(String(result.stdout ?? "")) };
}

// A 2xx answer is stored for next time, with the next page's link it carries.
function kept(url, answer, store) {
  const next = NEXT_LINK.exec(answer.headers.get("link") ?? "")?.[1] ?? null;
  const etag = answer.headers.get("etag");
  if (etag) {
    store.write({ url, etag, next, body: answer.body });
  }
  return { ok: true, body: answer.body, next, stored: false };
}

// Any answer but a 2xx comes back as gh gave it, so a 404 still reads as absence and a passing failure
// is still tried again by the snapshot's own retry. A gh that never reached GitHub is not charged.
function settled(url, { result, answer }, { store, requests }) {
  if (Number.isFinite(answer.status)) {
    requests.charged += 1;
  }
  const succeeded = result.status === 0 && answer.status >= SUCCESS.from && answer.status < SUCCESS.below;
  return succeeded ? kept(url, answer, store) : { ok: false, result: { ...result, stdout: answer.body } };
}

// One page, asked for with its stored ETag unless `fresh`. `stored` says the answer came from the store,
// and a 304 marks that entry as still in use so the store's prune keeps it.
// ASSUMPTION: gh api --include exits 1 on a 304 and prints its status line, and GitHub's 304 carries no
// Link header, as the live gh 2.x and GitHub did on 2026-12-07; the stored next link stands in for it.
export function readPage(url, context, fresh = false) {
  const stored = fresh ? null : context.store.read(url);
  const asked = ask(url, stored, context.spawn);
  if (stored && asked.answer.status === NOT_MODIFIED) {
    context.requests.notModified += 1;
    context.store.touch(url);
    return { ok: true, body: stored.body, next: stored.next, stored: true };
  }
  return settled(url, asked, context);
}
