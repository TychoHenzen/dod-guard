// The checks handoff-build.mjs runs on the evidence file, which supplies only
// what was observed: tasks[] of { id, commit, result } and rows{} keyed
// by row id of { observed, status } plus any of the OBSERVED_OPTIONAL_FIELDS of
// lib/handoff-values.mjs. carryForward is { fromHead, paths } (handoff-build.mjs
// --root checks it), deferredTo is a list of issue numbers and notExercised is a
// list of the expected clauses not exercised. An
// inapplicable entry may leave reason out when its planned row states one. Every planned task and
// row needs exactly one entry, and no entry may name a task or row the body does not plan or
// carry another field. Each check returns one message per problem.
// The checks of the tasks list live in handoff-task-problems.mjs.

import { observedResidualErrors } from "../../../lib/accepted-residual.mjs";
import { isPlainObject, isText, OBSERVED_OPTIONAL_FIELDS } from "../../../lib/handoff-values.mjs";
import { ACCEPTANCE_MATRIX_STATUSES } from "../../../lib/matrix-observed-status.mjs";
import { statedReason } from "../../../lib/matrix-row-normalize.mjs";
import { notExercisedErrors } from "../../../lib/not-exercised-clause.mjs";
import { carryEntryProblems } from "./handoff-carry-shape.mjs";

const STATUSES = new Set(ACCEPTANCE_MATRIX_STATUSES);
const ROW_FIELDS = new Set(["observed", "status", ...OBSERVED_OPTIONAL_FIELDS]);

// ASSUMPTION: an entry that is not a JSON object counts as missing, since the
// plan names no error for it and reading its fields would throw.
function hasEntry(rows, id) {
  return Object.hasOwn(rows, id) && isPlainObject(rows[id]);
}

function foreignFieldProblems(label, entry, { allowed, retired = {} }) {
  return Object.keys(entry)
    .filter((key) => !allowed.has(key))
    .map((key) => {
      if (Object.hasOwn(retired, key)) {
        return `${label} entry field ${key} is no longer part of the handoff: ${retired[key]}`;
      }
      return `${label} entry field ${key} comes from the plan, not the evidence file`;
    });
}

function rowProblems(id, entry) {
  const problems = foreignFieldProblems(`row ${id}`, entry, { allowed: ROW_FIELDS });
  if (!isText(entry.observed)) {
    problems.push(`row ${id} entry needs a non-empty observed`);
  }
  if (!STATUSES.has(entry.status)) {
    problems.push(`row ${id} entry status must be one of ${[...STATUSES].join(", ")}`);
  }
  if (Object.hasOwn(entry, "reason") && !isText(entry.reason)) {
    problems.push(`row ${id} entry reason must be non-empty text`);
  }
  problems.push(...carryEntryProblems(id, entry));
  return problems;
}

// The builder applies the proofs' own residual rule to the entry with its planned
// row's opt-in, and their notExercised rule, so a handoff it prints never fails
// post-push on either rule.
function entryProblems(row, entry) {
  const label = `row ${row.id} entry`;
  const residual = observedResidualErrors({ ...entry, acceptsResiduals: row.acceptsResiduals }, label);
  return [...rowProblems(row.id, entry), ...residual, ...notExercisedErrors(entry, label)];
}

// An inapplicable row says why. Without a reason of its own the builder takes the planned row's.
function reasonProblems(row, entry) {
  const unstated = entry.status === "inapplicable" && !Object.hasOwn(entry, "reason");
  if (unstated && statedReason(row) === null) {
    return [`row ${row.id} entry is inapplicable and needs a reason, because its planned row states none`];
  }
  return [];
}

function rowSetProblems(planned, rows) {
  const plannedIds = new Set(planned.map((row) => row.id));
  const supplied = planned.filter((row) => hasEntry(rows, row.id));
  return [
    ...planned.filter((row) => !hasEntry(rows, row.id)).map((row) => `row ${row.id} has no evidence entry`),
    ...Object.keys(rows)
      .filter((key) => !plannedIds.has(key))
      .map((key) => `evidence entry ${key} matches no planned row`),
    ...supplied.flatMap((row) => entryProblems(row, rows[row.id])),
    ...supplied.flatMap((row) => reasonProblems(row, rows[row.id])),
  ];
}

export { foreignFieldProblems, rowSetProblems };
