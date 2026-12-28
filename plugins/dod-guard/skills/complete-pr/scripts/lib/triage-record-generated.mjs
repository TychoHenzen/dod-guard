// The one line of the "## Conflict triage" record that the declared generated
// paths share. Nobody judges such a path, so however many of them conflict,
// the line has a fixed size: their count, and whether each one is set to be
// regenerated, the only decision such a path takes.

const isGenerated = (conflict) => conflict.class === "generated";

function generatedDecision(generated, decisionByPath) {
  if (generated.every((conflict) => decisionByPath.get(conflict.path)?.decision === "regenerate")) {
    return "regenerate";
  }
  return "not decided";
}

function generatedLines(conflicts, decisionByPath) {
  const generated = conflicts.filter(isGenerated);
  if (generated.length === 0) {
    return [];
  }
  return [`- ${generated.length} generated path(s): ${generatedDecision(generated, decisionByPath)}`];
}

export { generatedLines, isGenerated };
