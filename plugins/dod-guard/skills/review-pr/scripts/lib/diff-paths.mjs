// Git writes a path containing non-ASCII bytes, quotes, or control characters
// as a C-style quoted string ("b/docs/\303\274.md"), and ends `---`/`+++` lines
// with a TAB when the path contains a space. Both forms must decode, or such a
// file loses its changed lines and its findings.
const SIMPLE_ESCAPES = new Map([
  ["a", "\u0007"],
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["v", "\v"],
]);
// An octal byte escape, any other escaped character, or a run of literal text.
const QUOTED_TOKEN = /\\([0-7]{3})|\\(.)|([^\\]+)/gsu;
const OCTAL_RADIX = 8;
const SIDE_PREFIX = /^[ab]\//u;
const TRAILING_TERMINATOR = /\t?\r?$/u;

// Octal escapes are raw bytes of one UTF-8 sequence, so decode bytes, not
// characters.
function quotedTokenBytes([, octal, escaped, literal]) {
  if (octal) {
    return Buffer.of(Number.parseInt(octal, OCTAL_RADIX));
  }
  return Buffer.from(literal ?? SIMPLE_ESCAPES.get(escaped) ?? escaped, "utf8");
}

function decodeQuotedPath(value) {
  if (!(value.startsWith('"') && value.endsWith('"'))) {
    return value;
  }
  const body = value.slice(1, -1);
  return Buffer.concat([...body.matchAll(QUOTED_TOKEN)].map(quotedTokenBytes)).toString("utf8");
}

// Returns the repository path for one side of a diff, or null for /dev/null.
function unquoteDiffPath(raw) {
  const decoded = decodeQuotedPath(raw.replace(TRAILING_TERMINATOR, ""));
  if (decoded === "/dev/null") {
    return null;
  }
  // diff.mnemonicPrefix or diff.noprefix would otherwise leave a path that
  // matches no repository file.
  if (!SIDE_PREFIX.test(decoded)) {
    throw new Error(
      `Diff path ${decoded} lacks the a/ or b/ prefix; rerun git diff with --src-prefix=a/ --dst-prefix=b/`,
    );
  }
  return decoded.replace(SIDE_PREFIX, "");
}

// A `rename to` or `copy to` line names the path with no a/ or b/ prefix, and
// quotes it the same way as a `---` line.
function barePath(raw) {
  return decodeQuotedPath(raw.replace(TRAILING_TERMINATOR, ""));
}

export { barePath, unquoteDiffPath };
