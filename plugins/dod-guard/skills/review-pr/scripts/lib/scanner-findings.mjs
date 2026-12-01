import { scannerBody, scannerHeadline } from "./scanner-summary.mjs";

// One file's kept scanner violations become one finding. `scan --base` keeps
// findings the merge base already had out of the S ids, so each one here is new
// in the pull request.
//
// A file is MAJOR only when a high finding sits on a line the pull request
// added. Whole-file rules report a touched file's findings on every line, and
// the merge base check misses some of them: across 37 reviews in late November
// 2026, nine of the fourteen threads were scanner groups cited outside the
// lines the PR changed, eight of them led by `file-length` at line 1, while
// reviewers' real defects went to the minor notes. Those findings are notes
// now, so the five threads go to defects the pull request wrote.
// ASSUMPTION: a function-level rule cites the function's first line, so a pull
// request that grows a function without touching that line leaves its finding
// a note. The design lens still judges the function itself.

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
