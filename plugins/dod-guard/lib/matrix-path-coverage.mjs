const ACCEPTANCE_MATRIX_PATHS = Object.freeze([
  "identity/authorization",
  "interactive-control",
  "browser/e2e",
  "data/error",
  "recovery",
]);

const PATH_ALIASES = Object.freeze({
  "identity/authorization": ["identity", "authorization", "auth", "eligibility"],
  "interactive-control": ["interactive", "control", "zoom", "pan"],
  "browser/e2e": ["browser", "e2e", "end-to-end", "behavioral"],
  "data/error": ["data", "error", "boundary"],
  recovery: ["recovery", "retry", "fallback"],
});

function normalizePath(path) {
  return path.toLowerCase().replace(/\s+/gu, " ").trim();
}

function pathMatches(path, requiredPath) {
  const normalized = normalizePath(path);
  if (normalized.includes(requiredPath)) {
    return true;
  }
  return (PATH_ALIASES[requiredPath] ?? []).some((alias) => normalized.includes(alias));
}

function canTake(row, requiredPath, seenRows) {
  return row.path !== null && pathMatches(row.path, requiredPath) && !seenRows.has(row.index);
}

function pathErrors(rows, requiredPaths) {
  const matchedRows = new Map();
  const takeRow = (row, requiredPath, seenRows) => {
    seenRows.add(row.index);
    const assignedPath = matchedRows.get(row.index);
    if (assignedPath === undefined || assignRow(assignedPath, seenRows)) {
      matchedRows.set(row.index, requiredPath);
      return true;
    }
    return false;
  };
  const assignRow = (requiredPath, seenRows) =>
    rows.some((row) => canTake(row, requiredPath, seenRows) && takeRow(row, requiredPath, seenRows));

  return requiredPaths
    .filter((requiredPath) => !assignRow(requiredPath, new Set()))
    .map((requiredPath) => `missing acceptance row for ${requiredPath}`);
}

export { ACCEPTANCE_MATRIX_PATHS, pathErrors };
