import { scannerBody, scannerHeadline } from "./scanner-summary.mjs";

// Each bounded group of a file's kept scanner violations becomes one
// actionable finding. `scan --base` excludes unchanged findings. A high
// violation on an added line ranks MAJOR; all other kept groups rank MINOR.

// `changedLines` is the diff's added lines per file, as parseDiffLines returns
// them. A MAJOR file's thread sits on its first high finding on an added line.
function scannerFinding(file, violations, changedLines) {
  const sorted = [...violations].sort((left, right) => left.line - right.line || left.rule.localeCompare(right.rule));
  const added = changedLines.get(file) ?? new Set();
  const onChange = sorted.find((violation) => violation.severity === "high" && added.has(violation.line));
  const severity = onChange ? "MAJOR" : "MINOR";
  return {
    severity,
    file,
    line: (onChange ?? sorted[0]).line,
    headline: scannerHeadline(sorted),
    body: scannerBody(severity, sorted),
    scanner: true,
  };
}

export { scannerFinding };
