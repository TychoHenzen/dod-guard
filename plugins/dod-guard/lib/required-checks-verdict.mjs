// Judges whether a pull request's recorded required checks allow its delivery to count as verified.
const PASSING_CHECK_BUCKETS = new Set(["pass", "skipping"]);
const MISSING = { complete: false, reason: "required checks missing or empty" };

const BUCKETS = [
  ["pass", ["success", "passed", "pass", "skipped", "neutral"]],
  ["pending", ["pending", "queued", "in_progress"]],
  ["fail", ["failure", "failed", "fail", "cancelled", "cancel"]],
];

function checkBucket(check) {
  const bucket = check?.bucket ?? check?.conclusion ?? check?.status ?? check?.state;
  if (typeof bucket !== "string") return null;
  const normalized = bucket.toLowerCase();
  return BUCKETS.find(([, names]) => names.includes(normalized))?.[0] ?? normalized;
}

function checkListOf(value) {
  return Array.isArray(value) ? value : value?.checks;
}

// An empty list passes only when the reader says every required check came after the merge, which
// readMergedRequiredChecks records as predatesRequiredChecks. Any other empty list is no evidence.
function emptyListVerdict(value) {
  return value.predatesRequiredChecks === true ? { complete: true } : MISSING;
}

function requiredChecksComplete(value) {
  const checks = checkListOf(value);
  if (!Array.isArray(checks)) return MISSING;
  if (checks.length === 0) return emptyListVerdict(value);
  if (checks.some((check) => !PASSING_CHECK_BUCKETS.has(checkBucket(check))))
    return { complete: false, reason: "required checks are incomplete or failed" };
  if (value.complete === false) return { complete: false, reason: "required checks are incomplete" };
  return { complete: true };
}

export { requiredChecksComplete };
