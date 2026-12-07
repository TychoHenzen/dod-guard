// The store behind the snapshot's conditional reads (snapshot-conditional.mjs): one file per URL, holding
// the ETag GitHub last answered for it, the next page's link, and the body. An entry is only ever used
// after GitHub has answered 304 Not Modified to its ETag, so an entry that is missing, damaged or out of
// date costs one charged read and never a wrong answer. That is why every failure here reads as a miss.
// biome-ignore lint/correctness/noNodejsModules: The store hashes URLs into file names.
import { createHash } from "node:crypto";
// biome-ignore lint/correctness/noNodejsModules: The store keeps its entries on disk.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The store joins its folder and file names.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: A partial file is named after the process writing it.
import process from "node:process";

const DAY_MS = 86_400_000;
// An entry no snapshot has written or confirmed through a 304 for this long is removed. The prune walks
// the folder at most once a day, which the mtime of PRUNE_MARK records.
export const UNUSED_DAYS = 30;
export const PRUNE_MARK = "last-prune";

function fileOf(directory, url) {
  return join(directory, `${createHash("sha256").update(url).digest("hex")}.json`);
}

function isEntry(entry, url) {
  const next = entry?.next;
  return (
    entry?.url === url &&
    typeof entry.etag === "string" &&
    typeof entry.body === "string" &&
    (next === null || typeof next === "string")
  );
}

function readEntry(directory, url) {
  try {
    const entry = JSON.parse(readFileSync(fileOf(directory, url), "utf8"));
    return isEntry(entry, url) ? entry : null;
  } catch {
    return null;
  }
}

// Written through a per-process partial file renamed into place, so a reader never sees half an entry.
// On Windows the rename fails while another snapshot has the file open; the old entry then stays, and
// its next use costs one charged read.
function writeEntry(directory, entry) {
  const file = fileOf(directory, entry.url);
  const partial = `${file}.${process.pid}.partial`;
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(partial, JSON.stringify(entry));
    renameSync(partial, file);
  } catch {
    rmSync(partial, { force: true });
  }
}

// A store error only costs a later read, so it is ignored.
function quietly(action, fallback) {
  try {
    return action();
  } catch {
    return fallback;
  }
}

// True once a day: when the mark is a day old or missing, it is renewed and the prune runs.
function pruneDue(directory, nowMs) {
  const mark = join(directory, PRUNE_MARK);
  if (quietly(() => statSync(mark).mtimeMs > nowMs - DAY_MS, false)) {
    return false;
  }
  return quietly(() => {
    mkdirSync(directory, { recursive: true });
    writeFileSync(mark, "");
    return true;
  }, false);
}

function prune(directory, nowMs) {
  if (!pruneDue(directory, nowMs)) {
    return;
  }
  const cutoff = nowMs - UNUSED_DAYS * DAY_MS;
  for (const name of quietly(() => readdirSync(directory), [])) {
    const file = join(directory, name);
    // A file another snapshot holds or just removed is left for the next prune.
    quietly(() => statSync(file).mtimeMs < cutoff && rmSync(file, { force: true }));
  }
}

export function etagStore(directory, { now = Date.now } = {}) {
  return {
    read: (url) => readEntry(directory, url),
    write: (entry) => writeEntry(directory, entry),
    touch: (url) => quietly(() => utimesSync(fileOf(directory, url), now() / 1000, now() / 1000)),
    prune: () => prune(directory, now()),
  };
}
