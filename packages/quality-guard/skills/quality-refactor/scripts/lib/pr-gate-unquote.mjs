// Reads a path back from git's diff text. Git writes a path that holds a
// control character, a double quote, a backslash or, under its default
// core.quotePath, a non-ASCII byte as a C string in double quotes, with the
// bytes of the name as octal escapes. Every other path is written as it is.

// What each short escape stands for.
const SHORT_ESCAPES = new Map([
  ["a", "\x07"],
  ["b", "\b"],
  ["t", "\t"],
  ["n", "\n"],
  ["v", "\v"],
  ["f", "\f"],
  ["r", "\r"],
  ['"', '"'],
  ["\\", "\\"],
]);

// An escape, a run of plain text, or a lone backslash that git never writes.
const TOKEN = /\\([0-3][0-7]{2}|["\\abtnvfr])|[^\\]+|\\/g;
const OCTAL = /^[0-3][0-7]{2}$/;
const OCTAL_RADIX = 8;

function bytesOf([text, sequence]) {
  if (sequence === undefined) {
    return Buffer.from(text);
  }
  if (OCTAL.test(sequence)) {
    return Buffer.of(Number.parseInt(sequence, OCTAL_RADIX));
  }
  return Buffer.from(SHORT_ESCAPES.get(sequence));
}

// The octal escapes are the name's UTF-8 bytes, so the bytes are collected
// first and decoded once: one character spans several escapes.
export function unquoteGitPath(text) {
  if (text.length < 2 || !text.startsWith('"') || !text.endsWith('"')) {
    return text;
  }
  const inner = text.slice(1, -1);
  return Buffer.concat([...inner.matchAll(TOKEN)].map(bytesOf)).toString(
    "utf8",
  );
}
