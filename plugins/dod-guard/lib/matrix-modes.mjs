import { plannedResidualErrors } from "./accepted-residual.mjs";
import { ACCEPTANCE_MATRIX_STATUSES, observedStatusErrors } from "./matrix-observed-status.mjs";
import { ACCEPTANCE_MATRIX_FIELDS, textValue } from "./matrix-row-normalize.mjs";

// Refinement plans each row before any proof runs, so a planned row has no
// observed result or head yet and is either still to prove or ruled out.
const ACCEPTANCE_MATRIX_PLANNED_STATUSES = Object.freeze(["pending", "inapplicable"]);

function unplannedStatusErrors(row, label) {
  if (ACCEPTANCE_MATRIX_STATUSES.includes(row.status)) {
    return [`${label} has status ${row.status}, which is not a planned status`];
  }
  return [`${label} has unsupported status ${row.status}`];
}

function plannedStatusErrors(row, label) {
  const planned = row.status === null || ACCEPTANCE_MATRIX_PLANNED_STATUSES.includes(row.status);
  if (!planned) {
    return unplannedStatusErrors(row, label);
  }
  if (row.status === "inapplicable" && row.reason === null) {
    return [`${label} marked inapplicable without an explicit reason`];
  }
  return plannedResidualErrors(row, label);
}

// Observed rows carry proof results bound to a pushed head. Planned rows come
// from refinement, before any proof or head exists, so they need neither and
// each criterion needs a row still to prove rather than one already passing.
const MATRIX_MODES = Object.freeze({
  observed: Object.freeze({
    requiredFields: ACCEPTANCE_MATRIX_FIELDS.slice(1),
    statusErrors: observedStatusErrors,
    contractStatus: "pass",
    contractLabel: "passing",
    needsHead: true,
  }),
  planned: Object.freeze({
    requiredFields: ACCEPTANCE_MATRIX_FIELDS.slice(1).filter((field) => field !== "observed" && field !== "headSha"),
    statusErrors: plannedStatusErrors,
    contractStatus: "pending",
    contractLabel: "pending",
    needsHead: false,
  }),
});

function matrixMode(mode) {
  if (!Object.hasOwn(MATRIX_MODES, mode)) {
    throw new TypeError(`unknown acceptance matrix mode ${mode}`);
  }
  return MATRIX_MODES[mode];
}

function expectedHead(mode, headSha) {
  if (mode.needsHead) {
    return textValue(headSha);
  }
  return null;
}

export { expectedHead, matrixMode };
