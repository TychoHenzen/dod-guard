const STOPWORDS = new Set([
  "the",
  "this",
  "that",
  "these",
  "those",
  "with",
  "from",
  "into",
  "which",
  "when",
  "then",
]);

export function commentBody(comment) {
  return comment.text.replace(/^[\s/*#]+|[\s*/]+$/g, "").trim();
}

function stem(word) {
  for (const suffix of ["ies", "ing", "ed", "es", "s"]) {
    if (word.length > suffix.length + 2 && word.endsWith(suffix))
      return word.slice(0, -suffix.length);
  }
  return word;
}

export function contentWords(text) {
  const tokens = text.match(/[A-Z]+(?![a-z])|[A-Za-z][a-z]+/g) ?? [];
  return tokens
    .map((token) => stem(token.toLowerCase()))
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

// A delimiter line (`/**`, ` */`) or a markup line (`/// <summary>`) holds
// no words, so the same prose weighs the same in `//`, `/** */` or `///`.
// The line is split around tags, never stripped of them: it is only read.
const MARKUP = /<\/?[A-Za-z][^<>]*>/;
const MARKERS = /^[\s/*#!]+/;
const WORD = /[A-Za-z0-9]/;

function holdsProse(line) {
  const parts = line.replace(MARKERS, "").split(MARKUP);
  return parts.some((part) => WORD.test(part));
}

/** Lines of a comment that hold words. */
export function proseLines(text) {
  return text.split("\n").filter(holdsProse).length;
}
