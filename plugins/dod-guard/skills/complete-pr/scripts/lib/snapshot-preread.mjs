// The closure snapshot's pre-read. A snapshot asks GitHub for about 150 pages, and nearly all of them
// are unchanged since the last snapshot, so each read is one gh process that only brings back a 304.
// One after another those processes took two minutes on 2026-12-10, and three to five times that on a
// machine that was out of memory, which timed out the queue step that takes the snapshot. The pre-read
// asks for every page the last snapshot of the repository read, several at a time, before the snapshot
// is built. It leaves each answer where the snapshot's own read finds it: a 304 confirms the stored
// answer, and a new answer replaces it in the store. The snapshot then reads a confirmed page from the
// store without asking again, and asks as before for every page the pre-read did not settle.
// biome-ignore lint/correctness/noNodejsModules: The pre-read starts gh without waiting for it.
import { spawn } from "node:child_process";
import { askArgs, isSuccess, kept, NOT_MODIFIED, parseIncluded } from "./snapshot-conditional-page.mjs";

// ASSUMPTION: eight reads at a time stay far below GitHub's limit of 100 concurrent requests, also when
// the queues of three repositories take their snapshots at once, and standards/github-request-discipline.md
// asks only that read concurrency is bounded.
export const AT_A_TIME = 8;

// Starts gh and resolves with what spawnSync would answer. A gh that could not start resolves with no
// status, which reads as an answer that never reached GitHub.
export function startGh(args) {
  return new Promise((resolve) => {
    const child = spawn("gh", args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const output = { stdout: [], stderr: [] };
    child.stdout.on("data", (chunk) => output.stdout.push(chunk));
    child.stderr.on("data", (chunk) => output.stderr.push(chunk));
    child.on("error", (error) => resolve({ status: null, stdout: "", stderr: String(error.message) }));
    child.on("close", (status) => {
      resolve({
        status,
        stdout: Buffer.concat(output.stdout).toString(),
        stderr: Buffer.concat(output.stderr).toString(),
      });
    });
  });
}

// A new answer counts as confirmed only once the store holds it, because the snapshot reads it from
// there. An answer with no ETag, or one the store could not write, is asked for again by the snapshot.
function replaced(url, answer, store) {
  kept(url, answer, store);
  const etag = answer.headers.get("etag");
  return etag !== undefined && store.read(url)?.etag === etag ? { etag, unchanged: false } : null;
}

// What GitHub said of one stored page: `confirmed` is the ETag the store now holds for it and whether
// that answer is the unchanged one, or null when the snapshot must ask itself. `charged` and
// `notModified` count the answer as conditionalRunner's requests do. A page with no stored answer is
// not asked for: the snapshot's own read asks, with its retries.
async function confirm(url, { store, run }) {
  const stored = store.read(url);
  if (stored === null) {
    return { url, confirmed: null, charged: 0, notModified: 0 };
  }
  const result = await run(askArgs(url, stored));
  const answer = parseIncluded(String(result.stdout ?? ""));
  if (answer.status === NOT_MODIFIED) {
    return { url, confirmed: { etag: stored.etag, unchanged: true }, charged: 0, notModified: 1 };
  }
  const confirmed = isSuccess(result, answer) ? replaced(url, answer, store) : null;
  return { url, confirmed, charged: Number.isFinite(answer.status) ? 1 : 0, notModified: 0 };
}

// Runs `work` on every item, at most `limit` at a time, and resolves with the results in any order.
function pooled(items, limit, work) {
  const waiting = items[Symbol.iterator]();
  const results = [];
  const lane = () => {
    const next = waiting.next();
    return next.done
      ? Promise.resolve()
      : work(next.value).then((result) => {
          results.push(result);
          return lane();
        });
  };
  return Promise.all(Array.from({ length: limit }, lane)).then(() => results);
}

// Asks GitHub for every URL in `urls` that the store holds an answer for. Resolves with `confirmed`,
// the [url, { etag, unchanged }] pairs the snapshot may read from the store, and `requests`, what
// GitHub answered in all.
export async function preread({ store, urls, run = startGh, limit = AT_A_TIME }) {
  const results = await pooled(urls, limit, (url) => confirm(url, { store, run }));
  const requests = { charged: 0, notModified: 0 };
  for (const result of results) {
    requests.charged += result.charged;
    requests.notModified += result.notModified;
  }
  const settled = results.filter((result) => result.confirmed !== null);
  return { confirmed: settled.map((result) => [result.url, result.confirmed]), requests };
}
