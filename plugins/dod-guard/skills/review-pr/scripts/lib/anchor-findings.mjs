// GitHub attaches an inline review comment only to a line the diff shows: a line it adds (side RIGHT) or a
// line it removes (side LEFT). A finding goes on its own file first, so a file the PR only trims still gets
// a thread on that file and its GH-<id>. A diff that shows no line at all, such as a rename, takes the finding as
// a comment on the whole file, which GitHub allows without a line.
import { anchorNote } from "./anchor-note.mjs";

function nearestLine(lines, wanted) {
  return [...lines].reduce((best, line) => (Math.abs(line - wanted) < Math.abs(best - wanted) ? line : best));
}

function place(path, line, side) {
  return { path, line, side };
}

function firstOf(byFile, side) {
  for (const [file, lines] of byFile) {
    if (lines.size > 0) {
      return place(file, Math.min(...lines), side);
    }
  }
  return null;
}

function firstAnchor({ added, removed }) {
  return firstOf(added, "RIGHT") ?? firstOf(removed, "LEFT");
}

function ownAnchor(finding, { added, removed }) {
  const adds = added.get(finding.file);
  const cuts = removed.get(finding.file);
  if (adds?.size > 0) {
    return place(finding.file, nearestLine(adds, finding.line), "RIGHT");
  }
  if (cuts?.size > 0) {
    return place(finding.file, nearestLine(cuts, finding.line), "LEFT");
  }
  return null;
}

// A whole-file comment, on the finding's own file when the diff changes it, else on the first changed file.
function fileAnchor(finding, targets) {
  const path = targets.includes(finding.file) ? finding.file : targets[0];
  return path === undefined ? null : { path, subject: "file" };
}

// A caller passes no fallback for a finding that must not leave its file.
function anchor(finding, lines, fallback) {
  const chosen = ownAnchor(finding, lines) ?? fallback;
  if (!chosen) {
    return { ...finding, anchored: null };
  }
  const body = finding.body + anchorNote(finding, chosen);
  return { ...finding, anchored: chosen, body };
}

// Any original finding without a thread has no GH-<id>, so /fix-pr-review could not select it.
function requireAnchored(findings) {
  const loose = findings.filter((finding) => !finding.anchored);
  if (loose.length === 0) {
    return findings;
  }
  const cited = loose.map(({ file, line }) => `${file}:${line}`).join(", ");
  throw new Error(
    `No diff line can hold an inline comment for ${loose.length} finding(s): ${cited}. ` +
      "Nothing was posted; GitHub attaches a review thread only to a line the diff adds or removes.",
  );
}

// Every original finding must have a comment anchor.
//
// A scanner group describes its own file, so it never takes the cross-file
// fallback: a file the PR only trims anchors on one of its removed lines.
// Only a judged finding can cite a file outside the diff by design.
//
// A thread that still has no line refuses the build. Scanner groups are never
// BLOCKER and rank after judged findings, so listing them last keeps the order.
//
// `fileTargets` lists the changed files that show no line, which hold a thread only when the diff shows no line
// at all; a diff with a changed line keeps every thread on a line.
function anchoredThreads({ changedLines, removedLines, fileTargets = [] }, threads) {
  const lines = { added: changedLines, removed: removedLines };
  const fallback = firstAnchor(lines);
  const judged = threads
    .filter((finding) => !finding.scanner)
    .map((finding) => anchor(finding, lines, fallback ?? fileAnchor(finding, fileTargets)));
  const groups = threads
    .filter((finding) => finding.scanner)
    .map((finding) =>
      anchor(finding, lines, fileTargets.includes(finding.file) ? fileAnchor(finding, fileTargets) : null),
    );
  return requireAnchored([...judged, ...groups]);
}

export { anchor, anchoredThreads, firstAnchor, requireAnchored };
