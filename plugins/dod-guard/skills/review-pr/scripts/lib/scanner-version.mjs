// The oldest quality-guard release whose scanner accepts every option that
// scanner-run.mjs passes it. 0.8.9 is the first release with --settings-root.
// The review runs the scanner that is installed on the machine, not the one in
// the same commit, so a change that makes the review pass a newer option raises
// this number in the same change. The plugin-config check in CI fails while
// quality-guard's own version is lower, so the release exists before any review
// needs it.
const NEEDED_SCANNER_VERSION = "0.8.9";

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

function parts(version) {
  return VERSION_PATTERN.exec(String(version))?.slice(1).map(Number);
}

function isVersion(version) {
  return parts(version) !== undefined;
}

// True only when both sides are x.y.z and `version` sorts before `floor`.
// ASSUMPTION: a version that is not x.y.z is unknown, not old, so callers get
// the scanner's own error instead of a wrong "too old" claim.
function versionBelow(version, floor) {
  const have = parts(version);
  const need = parts(floor);
  if (!(have && need)) {
    return false;
  }
  const differing = have.findIndex((part, index) => part !== need[index]);
  return differing !== -1 && have[differing] < need[differing];
}

export { isVersion, NEEDED_SCANNER_VERSION, versionBelow };
