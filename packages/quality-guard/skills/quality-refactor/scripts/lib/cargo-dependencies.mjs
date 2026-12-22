// Reads the dependency tables of a parsed Cargo.toml.

// ASSUMPTION: dev-dependencies do not count. Cargo allows a loop through them,
// and they never reach what the crate ships.
const TABLES = new Set(["dependencies", "build-dependencies"]);
const INLINE_FIELD =
  /\b(path|package|workspace)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\w+))/g;

export const unquoted = (value) => value.replace(/^["']|["']$/g, "");

function inlineFields(value) {
  if (!value.startsWith("{")) { return {}; }
  return Object.fromEntries(
    Array.from(value.matchAll(INLINE_FIELD), (match) => [
      match[1],
      match[2] ?? match[3] ?? match[4],
    ]),
  );
}

// The dotted path below a dependency table, or null outside every one.
// [target.<cfg>.dependencies] holds dependencies too.
export function belowTable(path) {
  const start = path[0] === "target" ? 2 : 0;
  return TABLES.has(path[start]) ? path.slice(start + 1) : null;
}

export const belowWorkspaceTable = (path) =>
  path[0] === "workspace" && path[1] === "dependencies" ? path.slice(2) : null;

export function dependencyFields(entries, below) {
  const found = new Map();
  for (const { path, value } of entries) {
    const [key, field] = below(path) ?? [];
    if (key === undefined) { continue; }
    const fields = found.get(key) ?? {};
    found.set(key, fields);
    if (value === null) { continue; }
    Object.assign(
      fields,
      field === undefined ? inlineFields(value) : { [field]: unquoted(value) },
    );
  }
  return found;
}
