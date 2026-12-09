import { matchBracket } from "../offsets.mjs";

const CLASS_KINDS = new Set(["class", "record"]);
const BASE_ENTRY = /^\s*:\s*((?:global::)?[\w.]+)/;
// ASSUMPTION: C# code names interfaces I plus PascalCase, as the .NET naming
// guidelines ask, so a first base entry without that prefix is a base class.
const INTERFACE_NAME = /^I[A-Z]/;

function skipSpace(text, from) {
  const gap = text.slice(from).search(/\S/);
  return gap === -1 ? text.length : from + gap;
}

/**
 * Split a type header after its name into the primary-constructor parameter
 * text (null without one) and the rest, which holds any base list.
 */
export function splitTypeHeader(header, name) {
  const at = header.search(new RegExp(`\\b${name}\\b`)) + name.length;
  let cursor = skipSpace(header, at);
  if (header[cursor] === "<") {
    const close = matchBracket(header, cursor, "<>");
    if (close === -1) return { params: null, rest: "" };
    cursor = skipSpace(header, close + 1);
  }
  if (header[cursor] !== "(") {
    return { params: null, rest: header.slice(cursor) };
  }
  const close = matchBracket(header, cursor, "()");
  if (close === -1) return { params: null, rest: "" };
  const params = header.slice(cursor + 1, close);
  return { params, rest: header.slice(close + 1) };
}

function firstBase(header, type) {
  const { rest } = splitTypeHeader(header, type.name);
  return rest.match(BASE_ENTRY)?.[1].split(/\.|::/).pop();
}

/**
 * Whether a C# class or record names a base class, whose members its methods
 * reach through the implicit this. A struct only implements interfaces.
 */
export function derivesFromClass(header, type, lang) {
  if (lang !== "cs" || !CLASS_KINDS.has(type.kind)) return false;
  if (/^record\s+struct\b/.test(header)) return false;
  const base = firstBase(header, type);
  return base !== undefined && !INTERFACE_NAME.test(base);
}

/**
 * Whether a C# type lists a base class or an interface after its name. One
 * file cannot tell the two apart, and it cannot see the interface's members.
 */
export function hasBaseList(header, type, lang) {
  return lang === "cs" && firstBase(header, type) !== undefined;
}
