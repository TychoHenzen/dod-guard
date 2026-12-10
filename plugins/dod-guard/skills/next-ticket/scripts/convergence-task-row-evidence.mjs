import { evidenceValues } from "./convergence-core.mjs";

// A task's acceptanceEvidence and verificationEvidence name the acceptance-matrix
// rows that prove it, and every declared evidence id belongs to one owner. These
// ids name rows, not commits, so they get their own owner map: a row id may equal
// a criterion's or a task's own evidence token without being reused.
const ROW_EVIDENCE_FIELDS = Object.freeze(["acceptanceEvidence", "verificationEvidence"]);

// Every row id one task lists, once. Listing an id twice within one task is not
// a second owner, so only another task's listing is reported.
function taskRowEvidence(task) {
  return new Set(ROW_EVIDENCE_FIELDS.flatMap((field) => evidenceValues(task[field])));
}

function claimRowEvidence({ taskId, evidence, rowOwners, addRemainder }) {
  const owner = rowOwners.get(evidence);
  if (!owner) {
    rowOwners.set(evidence, taskId);
    return;
  }
  addRemainder("Plan and tasks", `evidence ${evidence} is listed under more than one task (${owner}, ${taskId})`);
}

// Names each acceptanceEvidence or verificationEvidence id that two tasks list.
export function checkSharedRowEvidence({ taskList, normalizedTaskIds, addRemainder }) {
  const rowOwners = new Map();
  // A task with no usable id was already reported and has no owner to name.
  for (const task of taskList.filter((entry) => normalizedTaskIds.has(entry))) {
    const taskId = normalizedTaskIds.get(task);
    for (const evidence of taskRowEvidence(task)) {
      claimRowEvidence({ taskId, evidence, rowOwners, addRemainder });
    }
  }
}
