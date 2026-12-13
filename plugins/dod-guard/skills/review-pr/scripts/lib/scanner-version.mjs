// Oldest quality-guard whose scanner accepts every option scanner-run.mjs passes (0.8.9 added --settings-root).
// The review runs the installed scanner, not this commit's, so a change that passes a newer option raises this
// number, and the plugin-config check in CI then requires quality-guard's own version to match.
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
