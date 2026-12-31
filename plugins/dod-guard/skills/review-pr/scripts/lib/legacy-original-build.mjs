import { anchoredThreads } from "./anchor-findings.mjs";
import { groupBy } from "./group-by.mjs";
import { mergedFindings } from "./merge-groups.mjs";
import { requireMergeOutput } from "./merge-output.mjs";
import { regenerate } from "./regenerated-inputs.mjs";
import { scannerFinding } from "./scanner-findings.mjs";
import { splitRulings } from "./scanner-rulings.mjs";

// Rebuild the groups of the old posted review, not today's smaller scanner chunks.
// This neither runs a review lens nor posts anything.
function originalScannerGroup(file, group, changedLines) {
  const finding = scannerFinding(file, group, changedLines);
  return {
    ...finding,
    recoveryBody: [
      `**${finding.severity}** quality-guard structural findings (${group.length})`,
      "",
      ...group.map((item) => `- \`${item.rule}\` line ${item.line}: ${item.message}`),
    ].join("\n"),
  };
}
function originalFindings(input) {
  const { judged, scanner, ...regenerated } = regenerate(input);
  requireMergeOutput(input.merge, { judged, scanner, plan: input.plan });
  const { kept } = splitRulings(input.merge.scanner, scanner, input.plan);
  const groups = [...groupBy(kept, "file")].map(([file, group]) =>
    originalScannerGroup(file, group, regenerated.changedLines),
  );
  return { regenerated, findings: [...mergedFindings(input.merge.groups, judged), ...groups] };
}
function originalComment(finding) {
  const { anchored, file, line, severity, headline, body, recoveryBody } = finding;
  return {
    ...anchored,
    body,
    sourcePath: file,
    sourceLine: line,
    severity,
    headline,
    recoveryBody: recoveryBody ?? body,
  };
}
export function rebuildLegacyOriginal(input) {
  const { regenerated, findings } = originalFindings(input);
  const comments = anchoredThreads(regenerated, findings).map(originalComment);
  return { commit_id: input.headSha, comments };
}
