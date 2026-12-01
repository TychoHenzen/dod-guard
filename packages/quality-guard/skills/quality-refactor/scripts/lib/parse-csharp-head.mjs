// A C# method header is the run of tokens between the previous member
// boundary (`;`, `{` or `}`) and the method name: attributes, modifiers,
// a return type, and the interface an explicit implementation names. A
// call such as `Foo(x) with { ... }`, `nameof(X) => true` or
// `#region Text (more)` is followed by braces too, but no such run of
// tokens comes before it.
import { boundaryBefore, matchBracket } from "./offsets.mjs";
import { readType, skipSpace } from "./parse-csharp-type.mjs";

const MODIFIERS = new Set([
  "public", "private", "protected", "internal", "static", "readonly",
  "sealed", "override", "virtual", "abstract", "async", "extern",
  "unsafe", "new", "partial", "file", "required", "volatile", "ref",
  "implicit", "explicit",
]);
const WORD = /[A-Za-z_]\w*(?=\s)/y;
const OPERATOR_TAIL = /\boperator\s*$/;

function skipAttributes(text, from) {
  let i = skipSpace(text, from);
  while (text[i] === "[") {
    const close = matchBracket(text, i, "[]");
    if (close === -1) return -1;
    i = skipSpace(text, close + 1);
  }
  return i;
}

function nextModifier(text, i) {
  WORD.lastIndex = i;
  const word = WORD.exec(text)?.[0];
  return MODIFIERS.has(word) ? word : null;
}

function splitModifiers(head) {
  let i = skipAttributes(head, 0);
  if (i === -1) return null;
  const modifiers = [];
  for (let word = nextModifier(head, i); word; word = nextModifier(head, i)) {
    modifiers.push(word);
    i = skipSpace(head, i + word.length);
  }
  return { modifiers, rest: head.slice(i).trimEnd() };
}

// `void IFoo.Bar()` names the interface it implements after the type.
function endsAtInterface(text, from) {
  const end = readType(text, from);
  return end !== -1 && text.slice(end).trim() === ".";
}

// The type must run to the name, or to an interface name and its dot.
function typedThrough(rest, end) {
  const after = skipSpace(rest, end);
  return after === rest.length || endsAtInterface(rest, after);
}

function returnTypeShape(rest) {
  if (rest === "" || rest === "~") return "none";
  const end = readType(rest, 0);
  return end !== -1 && typedThrough(rest, end) ? "typed" : null;
}

function shapeOf(parts) {
  if (!OPERATOR_TAIL.test(parts.rest)) return returnTypeShape(parts.rest);
  const shape = returnTypeShape(parts.rest.replace(OPERATOR_TAIL, "").trim());
  return shape === null ? null : "typed";
}

/**
 * Whether the text before `nameStart` declares a method called `name`.
 * A head with no return type declares a constructor or finalizer, so its
 * name must be a type this file declares, and `new` there starts an
 * object creation instead.
 */
export function declaresMethod({ code, nameStart, name, typeNames }) {
  const head = code.slice(boundaryBefore(code, nameStart), nameStart);
  const parts = splitModifiers(head);
  if (parts === null) return false;
  const shape = shapeOf(parts);
  if (shape !== "none") return shape === "typed";
  return typeNames.has(name) && !parts.modifiers.includes("new");
}
