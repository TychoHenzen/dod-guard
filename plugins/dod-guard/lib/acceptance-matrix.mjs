import { expectedHead, matrixMode } from "./matrix-modes.mjs";
import { ACCEPTANCE_MATRIX_PATHS, pathErrors } from "./matrix-path-coverage.mjs";
import { contractName, matrixRows, normalizeRow } from "./matrix-row-normalize.mjs";

function missingFieldErrors(row, label, requiredFields) {
  return requiredFields.filter((field) => row[field] === null).map((field) => `${label} is missing ${field}`);
}

function idErrors(row, label, seenIds) {
  if (row.id === null) {
    return [`${label} is missing id`];
  }
  const duplicate = seenIds.has(row.id);
  seenIds.add(row.id);
  if (duplicate) {
    return [`${label} duplicates an earlier id`];
  }
  return [];
}

function rowErrors(row, { expectedHeadSha, seenIds, mode }) {
  const label = row.id ?? `row ${row.index + 1}`;
  return [
    ...idErrors(row, label, seenIds),
    ...missingFieldErrors(row, label, mode.requiredFields),
    ...mode.statusErrors(row, label, expectedHeadSha),
  ];
}

function contractErrors(rows, requiredContracts, mode) {
  return requiredContracts
    .map(contractName)
    .filter(Boolean)
    .filter(
      (contract) =>
        !rows.some((row) => (row.id === contract || row.contract === contract) && row.status === mode.contractStatus),
    )
    .map((contract) => `missing ${mode.contractLabel} acceptance row for ${contract}`);
}

function validateRows(rows, expectedHeadSha, mode) {
  const errors = [];
  const seenIds = new Set();
  for (const row of rows) {
    errors.push(...rowErrors(row, { expectedHeadSha, seenIds, mode }));
  }
  return errors;
}

// The matrix as a whole: some rows, and the independently fetched head an observed matrix is bound to.
function shapeErrors(rows, mode, expectedHeadSha) {
  const errors = [];
  if (rows === null || rows.length === 0) {
    errors.push("acceptance matrix needs one row per contract or required user path");
  }
  if (mode.needsHead && expectedHeadSha === null) {
    errors.push("acceptance matrix needs an independently fetched current pushed head SHA");
  }
  return errors;
}

// mode "observed" (the default) checks a handoff matrix after push; mode
// "planned" checks the refinement matrix of the issue body before push.
function validateAcceptanceMatrix({
  matrix,
  headSha,
  requiredContracts = [],
  requiredPaths = ACCEPTANCE_MATRIX_PATHS,
  mode: modeName = "observed",
} = {}) {
  const mode = matrixMode(modeName);
  const rows = matrixRows(matrix);
  const expectedHeadSha = expectedHead(mode, headSha);
  const normalizedRows = [];
  if (rows !== null) {
    normalizedRows.push(...rows.map(normalizeRow));
  }

  const errors = [
    ...shapeErrors(rows, mode, expectedHeadSha),
    ...validateRows(normalizedRows, expectedHeadSha, mode),
    ...contractErrors(normalizedRows, requiredContracts, mode),
    ...pathErrors(normalizedRows, requiredPaths),
  ];

  return {
    valid: errors.length === 0,
    errors,
    rows: normalizedRows,
    headSha: expectedHeadSha,
  };
}

export { validateAcceptanceMatrix };
