import { isEntryPath } from "./config.mjs";
import { lineAt } from "./offsets.mjs";
import { referenceCounts } from "./rules-reachability-evidence.mjs";
import {
  EXPORT_BLOCK,
  EXPORT_PATTERNS,
} from "./rules-reachability-exports.mjs";
import { registeredMatcher } from "./rules-reachability-registered.mjs";
import { suggestionFor } from "./rule-suggestions.mjs";
function namesInList(match) {
  const names = [];
  let at = match.index + match[0].indexOf("{") + 1;
  for (const part of match[1].split(",")) {
    const alias = part
      .trim()
      .split(/\s+as\s+/)
      .pop();
    if (alias && /^[A-Za-z_$][\w$]*$/.test(alias))
      names.push({ name: alias, at: at + part.lastIndexOf(alias) });
    at += part.length + 1;
  }
  return names;
}
function matchesFor(pattern, code) {
  const matches = [];
  pattern.lastIndex = 0;
  let match = pattern.exec(code);
  while (match !== null) {
    matches.push(match);
    match = pattern.exec(code);
  }
  return matches;
}
function directExports(file, scan, isRegistered) {
  const found = new Map();
  for (const pattern of EXPORT_PATTERNS[file.lang] ?? []) {
    for (const match of matchesFor(pattern, scan.code)) {
      const offset = match.index + match[0].lastIndexOf(match[1]);
      const info = { line: lineAt(scan.starts, match.index), offset };
      if (file.lang === "cs")
        info.registered = isRegistered(scan.code, match.index);
      found.set(match[1], info);
    }
  }
  return found;
}
// A finding sits on the line that writes the name, so the pull-request gate
// sees a swapped name as a changed line.
function addReexports(found, scan) {
  const listed = matchesFor(EXPORT_BLOCK, scan.code).flatMap(namesInList);
  for (const { name, at } of listed) {
    if (!found.has(name))
      found.set(name, { line: lineAt(scan.starts, at), offset: -1 });
  }
  return found;
}
function exportsOf(file, scan, isRegistered) {
  const found = directExports(file, scan, isRegistered);
  return [...(file.lang === "ts" ? addReexports(found, scan) : found)].map(
    ([name, info]) => ({ name, ...info }),
  );
}
function violationForSymbol({ file, corpus, config, symbol }) {
  if (symbol.registered) return null;
  const { prod, test } = referenceCounts(symbol.name, corpus, {
    file: file.rel,
    offset: symbol.offset,
  });
  if (prod > 0) return null;
  const rule = test > 0 ? "test-only-export" : "dead-export";
  const message =
    test > 0
      ? `${symbol.name} is only referenced by tests ` +
        "- delete it and its tests"
      : `${symbol.name} is exported but never referenced anywhere`;
  return {
    file: file.rel,
    line: symbol.line,
    rule,
    severity: config.presence[rule],
    message,
    metric: 1,
    suggestion: suggestionFor(rule),
  };
}
function violationsForFile(file, corpus, config) {
  if (file.isTest || isEntryPath(file.rel)) return [];
  return exportsOf(file, corpus.scans.get(file.rel), corpus.isRegistered)
    .map((symbol) => violationForSymbol({ file, corpus, config, symbol }))
    .filter((violation) => violation !== null);
}

export function checkReachability({ files, scans, config, manifests = [] }) {
  const isRegistered = registeredMatcher(config.registeredAttributes);
  const corpus = { files, scans, manifests, isRegistered };
  return files.flatMap((file) => violationsForFile(file, corpus, config));
}
