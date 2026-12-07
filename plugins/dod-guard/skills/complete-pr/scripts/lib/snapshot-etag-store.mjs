// The store behind the snapshot's conditional reads (snapshot-conditional.mjs): one file per URL, holding
// the ETag GitHub last answered for it, the next page's link, and the body. An entry is only ever used
// after GitHub has answered 304 Not Modified to its ETag, so an entry that is missing, damaged or out of
// date costs one charged read and never a wrong answer. That is why every failure here reads as a miss.
// biome-ignore lint/correctness/noNodejsModules: The store hashes URLs into file names.
import { createHash } from "node:crypto";
// biome-ignore lint/correctness/noNodejsModules: The store keeps its entries on disk.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The store joins its folder and file names.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: A partial file is named after the process writing it.
import process from "node:process";

const DAY_MS = 86_400_000;
// An entry no snapshot has rewritten for this long is removed. One still in use costs one charged read
// the next time it is asked for, and is stored again.
export const UNUSED_DAYS = 30;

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

function namesIn(directory) {
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
}

// A file another snapshot holds or just removed is left for the next prune.
function removeOlder(file, cutoff) {
  try {
    if (statSync(file).mtimeMs < cutoff) {
      rmSync(file, { force: true });
    }
  } catch {
    // Left for the next prune.
  }
}

export function etagStore(directory, { now = Date.now } = {}) {
  return {
    read: (url) => readEntry(directory, url),
    write: (entry) => writeEntry(directory, entry),
    prune: () => {
      const cutoff = now() - UNUSED_DAYS * DAY_MS;
      for (const name of namesIn(directory)) {
        removeOlder(join(directory, name), cutoff);
      }
    },
  };
}
