// Reads a TOML text as flat dotted keys. The scanner has no dependencies, and
// the ruff width needs only table names and one integer, so this reads no more
// of TOML than that.

// Strings come before comments, so a "#" or "[" inside a string stays text.
const TOKEN = new RegExp(
  [
    String.raw`"""(?:\\[\s\S]|[^\\])*?"""`,
    String.raw`'''[\s\S]*?'''`,
    String.raw`"(?:\\.|[^"\\\n])*"`,
    String.raw`'[^'\n]*'`,
    String.raw`#[^\n]*`,
    String.raw`[[\]{}\n]`,
    String.raw`[^"'#[\]{}\n]+`,
    String.raw`["']`,
  ].join("|"),
  "g",
);

const NESTING = new Map([
  ["[", 1],
  ["{", 1],
  ["]", -1],
  ["}", -1],
]);

// A multi-line string is emptied, because no key read here holds one.
function kept(token) {
  if (token.startsWith("#")) return "";
  if (token.startsWith('"""') || token.startsWith("'''")) return '""';
  return token === "\n" ? " " : token;
}

// A statement ends at a newline outside every bracket.
function statements(text) {
  const found = [""];
  let depth = 0;
  for (const [token] of text.replaceAll("\r\n", "\n").matchAll(TOKEN)) {
    depth += NESTING.get(token) ?? 0;
    if (token === "\n" && depth === 0) {
      found.push("");
      continue;
    }
    found[found.length - 1] += kept(token);
  }
  return found.map((statement) => statement.trim());
}

const HEADER = /^\[\[?(.*?)\]?\]$/;
const PAIR = /^([^=]+)=(.*)$/;
const SEGMENT = /"([^"]*)"|'([^']*)'|[^\s."']+/g;

const keyPath = (text) =>
  Array.from(text.matchAll(SEGMENT), (m) => m[1] ?? m[2] ?? m[0]);

/**
 * Every table header and key of a TOML text as `{ path, value }`. `path` is the
 * full dotted name, and `value` the text after "=", or null for a header.
 */
export function tomlEntries(text) {
  let table = [];
  return statements(text).flatMap((statement) => {
    const header = HEADER.exec(statement);
    if (header !== null) {
      table = keyPath(header[1]);
      return [{ path: table, value: null }];
    }
    const pair = PAIR.exec(statement);
    if (pair === null) return [];
    // ASSUMPTION: an inline table stays one value and its keys are not read,
    // because ruff settings are written as tables or dotted keys.
    return [{ path: [...table, ...keyPath(pair[1])], value: pair[2].trim() }];
  });
}
