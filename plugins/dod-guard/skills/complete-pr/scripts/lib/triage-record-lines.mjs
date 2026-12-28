// The lines of the "## Conflict triage" record for triage-record.mjs, which checks their counts and
// sizes. Each value is folded onto one line, so one entry never spans two.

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

const isGenerated = (conflict) => conflict.class === "generated";

// Nobody judges a declared generated path, so however many of them conflict,
// the record gives them one line of a fixed size: their count, and whether
// each one is set to be regenerated, the only decision such a path takes.
function generatedDecision(generated, decisionByPath) {
  if (generated.every((conflict) => decisionByPath.get(conflict.path)?.decision === "regenerate")) {
    return "regenerate";
  }
  return "not decided";
}

function generatedLines(generated, decisionByPath) {
  if (generated.length === 0) {
    return [];
  }
  return [`- ${generated.length} generated path(s): ${generatedDecision(generated, decisionByPath)}`];
}

function conflictLines(conflicts, decisionByPath) {
  const judged = conflicts
    .filter((conflict) => !isGenerated(conflict))
    .map((conflict) => conflictLine(conflict, decisionByPath.get(conflict.path)));
  return [...judged, ...generatedLines(conflicts.filter(isGenerated), decisionByPath)];
}

function answerLine(answer) {
  return `- ${oneLine(answer.id)}: ${oneLine(answer.fact)} (${oneLine(answer.citation)})`;
}

function verificationLine(entry) {
  return `- ${oneLine(entry.name)}: ${oneLine(entry.result)}`;
}

export { isGenerated };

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
