// Tells a C# type declaration from the same keyword used another way.
const TYPE_MODIFIERS = new Set([
  "public", "private", "protected", "internal", "static", "sealed",
  "abstract", "partial", "readonly", "ref", "unsafe", "new", "file",
]);

const SPACE = /\s/;
const WORD_CHAR = /\w/;

function spaceBefore(code, from) {
  let i = from;
  while (i >= 0 && SPACE.test(code[i])) {
    i -= 1;
  }
  return i;
}

// The offset before the `[` of the attribute list that ends at `close`, or
// `close` itself when no `[` matches. An attribute argument may hold brackets
// and braces of its own, as in `[Marker(new[] { 1 })]`.
function beforeAttribute(code, close) {
  let depth = 0;
  for (let i = close; i >= 0; i -= 1) {
    depth += (code[i] === "]") - (code[i] === "[");
    if (depth === 0) {
      return i - 1;
    }
  }
  return close;
}

function beforeModifier(code, end) {
  let start = end;
  while (start >= 0 && WORD_CHAR.test(code[start])) {
    start -= 1;
  }
  if (TYPE_MODIFIERS.has(code.slice(start + 1, end + 1))) {
    return start;
  }
  return end;
}

/**
 * Whether the type keyword at `offset` starts a declaration: only modifiers
 * and attributes stand between it and the previous member boundary. That is
 * not so for `class` after `where T :` or for `record` as a variable name.
 */
export function startsDeclaration(code, offset) {
  let i = spaceBefore(code, offset - 1);
  while (i >= 0) {
    let read = beforeModifier;
    if (code[i] === "]") {
      read = beforeAttribute;
    }
    const before = read(code, i);
    if (before === i) {
      break;
    }
    i = spaceBefore(code, before);
  }
  return i < 0 || ";{}".includes(code[i]);
}
