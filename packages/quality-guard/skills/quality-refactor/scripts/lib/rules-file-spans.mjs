import { matchBracket } from "./offsets.mjs";
import { splitParams } from "./parse-expressions.mjs";
import { findRustImpls } from "./parse-types.mjs";
import { fieldsFor } from "./rules-file-members.mjs";
import {
  derivesFromClass,
  hasBaseList,
  splitTypeHeader,
} from "./rules-file/type-header.mjs";

// A `;` before the first `{` ends a body-less declaration such as
// `record Point(int X, int Y);` or `class Foo;`. The next `{` then belongs
// to another type.
function bracedSpan(code, offset) {
  const open = code.indexOf("{", offset);
  if (open === -1) return null;
  if (code.slice(offset, open).includes(";")) return null;
  const close = matchBracket(code, open, "{}");
  if (close === -1) return null;
  return { open, close, body: code.slice(open, close) };
}

// `[property: Json("id")] string Id = ""` names Id; Kotlin's
// `val id: String` names id.
function parameterName(param) {
  const bare = param.replace(/\[[^\]]*\]|@\w+(?:\([^)]*\))?/g, "");
  const declared = bare.split("=")[0];
  const typed = declared.match(/([A-Za-z_]\w*)\s*:/);
  return typed?.[1] ?? declared.match(/([A-Za-z_]\w*)\s*$/)?.[1];
}

/**
 * The parameters of a record or of a class with a primary constructor are
 * instance state in C#, Java and Kotlin: every member body can read them.
 */
function primaryParameters(header, name) {
  const { params } = splitTypeHeader(header, name);
  return params === null ? [] : splitParams(params).map(parameterName);
}

function typeFields({ header, type, span, lang }) {
  const fields = fieldsFor(span.body, lang);
  for (const name of primaryParameters(header, type.name)) {
    if (name) fields.add(name);
  }
  return fields;
}

export function typeSpans(code, types, lang) {
  const spans = [];
  const fieldsByType = new Map();
  for (const type of types) {
    const span = bracedSpan(code, type.offset);
    // A Rust unit or tuple struct has no braces but still owns its impl.
    if (span === null) fieldsByType.set(type.name, new Set());
    if (span === null) continue;
    const header = code.slice(type.offset, span.open);
    const fields = typeFields({ header, type, span, lang });
    fieldsByType.set(type.name, fields);
    spans.push({
      name: type.name,
      kind: type.kind,
      open: span.open,
      close: span.close,
      fields,
      body: span.body,
      derives: derivesFromClass(header, type, lang),
      hasBaseList: hasBaseList(header, type, lang),
    });
  }
  return { spans, fieldsByType };
}

function implSpans(code, fieldsByType) {
  const spans = [];
  for (const impl of findRustImpls(code)) {
    const span = bracedSpan(code, impl.offset);
    if (span === null) continue;
    spans.push({
      name: impl.typeName,
      kind: "impl",
      open: span.open,
      close: span.close,
      fields: fieldsByType.get(impl.typeName) ?? null,
      body: span.body,
    });
  }
  return spans;
}

export function classSpans(code, types, lang) {
  const { spans, fieldsByType } = typeSpans(code, types, lang);
  return lang === "rs" ? [...spans, ...implSpans(code, fieldsByType)] : spans;
}
