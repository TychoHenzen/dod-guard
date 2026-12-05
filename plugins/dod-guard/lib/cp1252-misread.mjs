// Finds UTF-8 text that something read as cp1252 before it was saved again. The
// result is still valid UTF-8, so the strict file reader accepts it, and GitHub
// would show two to four wrong characters in place of each original one.
// Every character here is built from its code point, so no tool that misreads
// this file can change what it looks for.

const chars = (...codes) => String.fromCodePoint(...codes);

// What cp1252 shows for the continuation bytes 0x80 to 0x9F.
const PUNCTUATION = chars(
  ...[0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030],
  ...[0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022],
  ...[0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178],
);

// The range keeps the control characters too, because some decoders pass through
// the bytes cp1252 leaves unassigned.
const TAIL = `[${chars(0x80)}-${chars(0xbf)}${PUNCTUATION}]`;

// Other lead characters stay out because ordinary European text puts them before
// quotes, as German does with a sharp s and French with an accented a.
const MISREAD = new RegExp(
  [
    // Accented letters and signs.
    `[${chars(0xc2, 0xc3)}]${TAIL}`,
    // Punctuation, symbols and the byte-order mark.
    `[${chars(0xe2, 0xef)}]${TAIL}{2}`,
    // Emoji.
    `${chars(0xf0, 0x178)}${TAIL}{2}`,
  ].join("|"),
  "u",
);

const HEX = 16;
const MIN_DIGITS = 4;

function codePointName(char) {
  return `U+${char.codePointAt(0).toString(HEX).toUpperCase().padStart(MIN_DIGITS, "0")}`;
}

// The sentence names code points instead of repeating the characters, so it can
// itself be posted without being refused.
function misreadProblem(text, what = "the text") {
  for (const [index, line] of text.split("\n").entries()) {
    const found = MISREAD.exec(line);
    if (found) {
      const points = Array.from(found[0], codePointName).join(" ");
      return (
        `${what} line ${index + 1} holds ${points}, which is UTF-8 text read as cp1252. Nothing was posted. ` +
        'Read the source as UTF-8 (Python: encoding="utf-8") and write the text again. ' +
        "To quote such characters on purpose, name their code points."
      );
    }
  }
  return null;
}

export { misreadProblem };
