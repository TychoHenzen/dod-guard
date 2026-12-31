import { shownPath } from "./finding-text.mjs";

function relocated(chosen, finding) {
  return chosen.side === "LEFT" || chosen.path !== finding.file || chosen.line !== finding.line;
}

function citedNote(finding, chosen) {
  const cited = `\n\nCited location: \`${shownPath(finding.file)}:${finding.line}\``;
  if (chosen.subject === "file") {
    return chosen.path === finding.file
      ? `${cited}. The diff shows no line of this file, so the comment sits on the whole file.`
      : `${cited}, which is outside the files this PR changes, so the comment sits on the first changed file.`;
  }
  if (chosen.side === "LEFT" && chosen.path === finding.file) {
    return `${cited}. This PR only removes lines from this file, so the comment sits on the nearest removed line.`;
  }
  return `${cited}, which is outside the lines this PR changes.`;
}

export function anchorNote(finding, chosen) {
  return relocated(chosen, finding) ? citedNote(finding, chosen) : "";
}
