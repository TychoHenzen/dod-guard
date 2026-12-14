// Path handling for the pull-request gate: normalizing scanner and git paths,
// skipping generated output, and reading `git diff --name-status` rows.
import { unquoteGitPath } from "./pr-gate-unquote.mjs";

// Built-in exclusions of the gate; a repository adds its own through
// excludePaths in .quality-guard.json.
export const GENERATED_PATHS = ["/dist/", "/dist-test/", "/node_modules/"];

export function normalizePath(path) {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

export function isGenerated(path, excludes = GENERATED_PATHS) {
  const normalized = `/${normalizePath(path)}`;
  return excludes.some((fragment) => normalized.includes(fragment));
}

// Where the file lived at the merge base: the old name for a rename or copy,
// null for an added file. git quotes a name per field, so each is read alone.
function toRow(line) {
  const [status, ...names] = line.split("\t");
  const [first, second] = names.map(unquoteGitPath);
  if (status.startsWith("R") || status.startsWith("C"))
    return { path: second, basePath: first };
  if (status.startsWith("A")) return { path: first, basePath: null };
  return { path: first, basePath: first };
}

const normalizeRow = ({ path, basePath }) => ({
  path: normalizePath(path),
  basePath: basePath === null ? null : normalizePath(basePath),
});

/** Turn `git diff --name-status -M` output into `{ path, basePath }` rows. */
export function parseNameStatus(output) {
  const lines = output.split("\n").map((line) => line.trim());
  return lines.filter(Boolean).map(toRow).map(normalizeRow);
}
