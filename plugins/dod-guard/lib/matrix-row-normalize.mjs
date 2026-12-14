import { OBSERVED_OPTIONAL_FIELDS, presentFields } from "./handoff-values.mjs";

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

// A row states why it is inapplicable under either name. Null when it states none.
function statedReason(row) {
  return textValue(row?.reason) ?? textValue(row?.inapplicableReason);
}

// The reason a built matrix row carries: the evidence entry's own, else the planned row's for an
// inapplicable entry. Null when there is none.
function matrixReason(planned, entry) {
  if (Object.hasOwn(entry, "reason")) {
    return entry.reason;
  }
  if (entry.status === "inapplicable") {
    return statedReason(planned);
  }
  return null;
}

function normalizeRow(row, index) {
  const normalized = Object.fromEntries(ACCEPTANCE_MATRIX_FIELDS.map((field) => [field, fieldValue(row, field)]));
  normalized.index = index;
  // The optional fields are not acceptance fields, so each is kept only when the row supplies it and
  // a row without them normalizes as before. reason is the exception: every row states it or null.
  Object.assign(normalized, presentFields(row ?? {}, [...OBSERVED_OPTIONAL_FIELDS, "acceptsResiduals"]));
  normalized.reason = statedReason(row);
  if (normalized.status !== null) {
    normalized.status = normalizeStatus(normalized.status);
  }
  return normalized;
}

export { ACCEPTANCE_MATRIX_FIELDS, contractName, matrixReason, matrixRows, normalizeRow, statedReason, textValue };
