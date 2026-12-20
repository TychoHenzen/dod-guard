// The code review runs the quality-guard scanner that is installed on the
// machine, so a review that needs a newer scanner than this commit's
// quality-guard version can never find one. The check compares the version the
// review needs with quality-guard's own version on the same commit.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  NEEDED_SCANNER_VERSION,
  versionBelow,
} from "../../../plugins/dod-guard/skills/review-pr/scripts/lib/scanner-version.mjs";

const QUALITY_GUARD_PACKAGE = "packages/quality-guard/package.json";

const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

// Lives here, not beside versionBelow, because only this check asks whether the
// version the review needs is well formed.
function isVersion(version) {
  return VERSION_PATTERN.test(String(version));
}

function ownVersion(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8")).version;
  } catch {
    // An unreadable package.json is reported by the plugin version checks.
  }
}

/**
 * Reports one violation when `needed` is newer than quality-guard's own
 * version under `root`. An own version that is not x.y.z, or a package.json
 * that cannot be read, is already reported by the plugin version checks, so it
 * adds nothing here.
 */
function checkScannerVersion(root, report, needed = NEEDED_SCANNER_VERSION) {
  const file = join(root, QUALITY_GUARD_PACKAGE);
  const own = ownVersion(file);
  if (!isVersion(needed)) {
    report(file, `the version the review needs must be x.y.z, got ${JSON.stringify(needed)}`);
    return;
  }
  if (versionBelow(own, needed)) {
    const problem = `the review needs quality-guard ${needed} or later, but quality-guard's version is ${own}`;
    report(file, `${problem}; raise quality-guard's version to at least ${needed} in the same change`);
  }
}

export { checkScannerVersion };
