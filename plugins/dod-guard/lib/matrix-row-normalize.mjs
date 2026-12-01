import { residualFields } from "./accepted-residual.mjs";

const FIELD_ALIASES = Object.freeze({
  id: ["id", "criterionId"],
  contract: ["contract", "criterion", "acceptanceCriterion"],
  path: ["path", "risk", "riskOrPath", "userPath"],
  proof: ["proof", "proofAction", "step"],
  expected: ["expected", "expectedObservable"],
  observed: ["observed", "observedResult"],
  status: ["status"],
  evidence: ["evidence", "evidenceLocation"],
  headSha: ["headSha", "exactHeadSha", "head"],
});

const ACCEPTANCE_MATRIX_FIELDS = Object.freeze(Object.keys(FIELD_ALIASES));

function textValue(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  return value.trim();
}

function fieldValue(row, field) {
  for (const alias of FIELD_ALIASES[field]) {
    const value = textValue(row?.[alias]);
    if (value !== null) {
      return value;
    }
  }
  return null;
}

function normalizeStatus(status) {
  const normalized = status.toLowerCase();
  if (normalized === "not-applicable") {
    return "inapplicable";
  }
  return normalized;
}

function contractName(value) {
  if (typeof value === "string") {
    return textValue(value);
  }
  return fieldValue(value, "id") ?? fieldValue(value, "contract");
}

function matrixRows(matrix) {
  if (Array.isArray(matrix)) {
    return matrix;
  }
  if (Array.isArray(matrix?.rows)) {
    return matrix.rows;
  }
  return null;
}

// The optional carryForward record is not an acceptance field, so it is kept
// only when the row supplies one and rows without it normalize as before.
function carryForwardField(row) {
  if (Object.hasOwn(row ?? {}, "carryForward")) {
    return { carryForward: row.carryForward };
  }
  return {};
}

function normalizeRow(row, index) {
  const normalized = Object.fromEntries(ACCEPTANCE_MATRIX_FIELDS.map((field) => [field, fieldValue(row, field)]));
  normalized.index = index;
  normalized.reason = textValue(row?.reason) ?? textValue(row?.inapplicableReason);
  Object.assign(normalized, carryForwardField(row), residualFields(row));
  if (normalized.status !== null) {
    normalized.status = normalizeStatus(normalized.status);
  }
  return normalized;
}

export { ACCEPTANCE_MATRIX_FIELDS, contractName, matrixRows, normalizeRow, textValue };
