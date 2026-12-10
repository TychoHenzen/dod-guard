// The pages the last snapshot of one repository read, kept beside the ETag store so the next snapshot's
// pre-read (snapshot-preread.mjs) knows what to ask for ahead of its reads. A list that is missing,
// damaged or out of date only costs the pre-read: a page it leaves out is asked for by the snapshot
// itself, and a page the snapshot no longer reads is asked for once more and dropped from the next list.
// That is why every failure here reads as an empty list.
// biome-ignore lint/correctness/noNodejsModules: The list's file name is a hash of the repository.
import { createHash } from "node:crypto";
// biome-ignore lint/correctness/noNodejsModules: The list is kept on disk.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: The list sits in the store's folder.
import { join } from "node:path";
// biome-ignore lint/correctness/noNodejsModules: A partial file is named after the process writing it.
import process from "node:process";

// GitHub reads repository names without regard to case, so one repository keeps one list.
function fileOf(directory, repository) {
  const name = createHash("sha256").update(repository.toLowerCase()).digest("hex");
  return join(directory, `reads-${name}.json`);
}

export function readUrls(directory, repository) {
  try {
    const { urls } = JSON.parse(readFileSync(fileOf(directory, repository), "utf8"));
    return Array.isArray(urls) ? urls.filter((url) => typeof url === "string") : [];
  } catch {
    return [];
  }
}

// Written through a per-process partial file renamed into place, as the store writes its entries.
export function writeUrls(directory, repository, urls) {
  const file = fileOf(directory, repository);
  const partial = `${file}.${process.pid}.partial`;
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(partial, JSON.stringify({ repository, urls }));
    renameSync(partial, file);
  } catch {
    rmSync(partial, { force: true });
  }
}
