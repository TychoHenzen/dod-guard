// The owner search tells a distinctive file name from a common one by the files of the checkout.

import { spawnSync } from "node:child_process";
import process from "node:process";

const MAX_LISTING_BYTES = 268_435_456; // 256 MB, far above any repository's file listing

// Tracked and untracked files, so a planned file that is not committed yet counts as existing. A failed listing
// throws: a search that cannot tell a distinctive name from a common one would report no owner for a file that
// has one.
function readRepositoryFiles(root = process.cwd(), run = spawnSync) {
  const args = ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const result = run("git", args, { encoding: "utf8", maxBuffer: MAX_LISTING_BYTES });
  if (result.error || result.status !== 0) {
    throw new Error(`git ls-files failed in ${root}: ${(result.error?.message ?? result.stderr).trim()}`);
  }
  return result.stdout.split("\0").filter(Boolean);
}

export { readRepositoryFiles };
