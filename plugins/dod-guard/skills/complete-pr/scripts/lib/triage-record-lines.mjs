// The lines of the "## Conflict triage" record for triage-record.mjs, which checks their counts and
// sizes. Each value is folded onto one line, so one entry never spans two.
import { generatedLines, isGenerated } from "./triage-record-generated.mjs";

function oneLine(value) {
  return String(value ?? "")
    .replace(/\s+/gu, " ")
    .trim();
}

function listOrNone(items, render) {
  if (items.length === 0) {
    return ["- none"];
  }
  return items.map(render);
}

function mergeText(mergeSha) {
  if (!mergeSha) {
    return "none";
  }
  return `\`${mergeSha}\``;
}

function stopText(stop) {
  if (!stop) {
    return "none";
  }
  return `${stop.stop}: ${oneLine(stop.reason)}`;
}

function summaryLines({ trustedHead, recordedBase, mergeSha, stop }) {
  const lines = [
    "## Conflict triage",
    "",
    `- Base: \`${recordedBase}\``,
    `- Trusted head: \`${trustedHead}\``,
    `- Merge: ${mergeText(mergeSha)}`,
    `- Stop: ${stopText(stop)}`,
  ];
  if (stop?.decisionNeeded) {
    lines.push(`- Decision needed: ${oneLine(stop.decisionNeeded)}`);
  }
  return lines;
}

function basisLine(basis) {
  return `- ${oneLine(basis.id)}: ${oneLine(basis.text)}`;
}

function conflictLine(conflict, decision = {}) {
  const questions = (decision.questionIds ?? []).map(oneLine).join(", ") || "none";
  const judged = `${oneLine(decision.decision ?? "none")}, basis ${oneLine(decision.basis ?? "none")}`;
  return `- \`${oneLine(conflict.path)}\` (${oneLine(conflict.class)}): ${judged}, questions ${questions}`;
}

// One line for each judged path, then the one line the generated paths share.
function conflictLines(conflicts, decisionByPath) {
  const judged = conflicts
    .filter((conflict) => !isGenerated(conflict))
    .map((conflict) => conflictLine(conflict, decisionByPath.get(conflict.path)));
  return [...judged, ...generatedLines(conflicts, decisionByPath)];
}

function answerLine(answer) {
  return `- ${oneLine(answer.id)}: ${oneLine(answer.fact)} (${oneLine(answer.citation)})`;
}

function verificationLine(entry) {
  return `- ${oneLine(entry.name)}: ${oneLine(entry.result)}`;
}

export function recordLines(input) {
  const { conflicts, bases, decisions, answers, verification } = input;
  const decisionByPath = new Map(decisions.map((decision) => [decision.path, decision]));
  return [
    ...summaryLines(input),
    "",
    "Bases:",
    ...listOrNone(bases, basisLine),
    "",
    "Conflicts:",
    ...listOrNone(conflictLines(conflicts, decisionByPath), (line) => line),
    "",
    "Investigator answers used:",
    ...listOrNone(answers, answerLine),
    "",
    "Verification:",
    ...listOrNone(verification, verificationLine),
  ];
}
