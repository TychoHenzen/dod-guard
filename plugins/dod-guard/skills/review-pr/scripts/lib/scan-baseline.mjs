import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { readDescriptor, runScanner, scanToFile } from "./scanner-run.mjs";

// Which scanner findings a pull request did not introduce. The answer comes
// from the installed quality-guard's own PR gate code, so a review and the CI
// gate agree about what is new: same changed-file list with renames, same
// finding identity, same matching by count, same moved-code rule. One
// deliberate difference: a finding that grew since the base is new here, while
// the gate lists it as pre-existing and does not block on it.

function gateModule(lib, name) {
  const path = join(lib, name);
  if (!existsSync(path)) {
    throw new Error(`quality-guard at ${lib} lacks ${name}; update quality-guard to a release that has the PR gate`);
  }
  return import(pathToFileURL(path).href);
}

async function gateModules(scanner) {
  const lib = join(dirname(scanner), "lib");
  const compare = await gateModule(lib, "pr-gate-compare.mjs");
  const scan = await gateModule(lib, "pr-gate-scan.mjs");
  const tree = await gateModule(lib, "merge-base-tree.mjs");
  return { classifyChanges: compare.classifyChanges, changedFiles: scan.changedFiles, exportTree: tree.exportTree };
}

// A finding that got worse since the base counts as new: this pull request worsened it.
// classifyChanges returns those findings as copies, so `place` finds them again by position.
const place = (finding) => JSON.stringify([finding.file, finding.line, finding.rule, finding.message]);

function markPreexisting(violations, classified) {
  const worse = new Set(classified.worsened.map(place));
  const kept = classified.existing.filter((finding) => !worse.has(place(finding)));
  const preexisting = new Set([...kept, ...classified.moved]);
  let marked = 0;
  for (const violation of violations) {
    if (preexisting.has(violation)) {
      violation.existing = true;
      marked += 1;
    }
  }
  return marked;
}

// The exported tree holds only tracked files. Its report is written next to the
// tree, so the tree's cleanup removes it.
function baseViolations(scanner, dir) {
  return scanToFile(scanner, dir, join(dirname(dir), "base-scan.json")).violations ?? [];
}

// Scans the head into the descriptor `out` and returns its report with each
// violation the merge base `base` already had marked in place. The head is
// judged by the merge base's own settings (line widths, excludePaths,
// registeredAttributes), as the CI gate judges it, so a pull request that edits
// them cannot change what its own review reports.
async function baselinedScan({ scanner, root, base, out }) {
  const gate = await gateModules(scanner);
  const files = gate.changedFiles(base, root);
  const { dir, cleanup } = gate.exportTree(root, base);
  try {
    runScanner({ scanner, root, fd: out, settingsRoot: dir });
    const raw = JSON.parse(readDescriptor(out));
    const violations = raw.violations ?? [];
    const classified = gate.classifyChanges({ files, head: violations, base: baseViolations(scanner, dir) });
    const baseline = { base, existing: markPreexisting(violations, classified), fresh: classified.fresh.length };
    return { ...raw, baseline };
  } finally {
    cleanup();
  }
}

export { baselinedScan, gateModules, markPreexisting };
