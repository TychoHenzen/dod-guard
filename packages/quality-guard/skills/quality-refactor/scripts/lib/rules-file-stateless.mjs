import { lineAt } from "./offsets.mjs";
import {
  isOverridable,
  isStatic,
  overridesContract,
} from "./rules-file-checks.mjs";
import { reachesInherited } from "./rules-file/inherited.mjs";
import { encloses } from "./rules-file/state-support.mjs";
import { push } from "./violations.mjs";

export function enclosingClass(spans, fn) {
  return (
    spans.find((span) => fn.headerStart > span.open && fn.end < span.close) ??
    null
  );
}

function interpolationsInFn(fn, context) {
  const end = lineAt(context.starts, fn.end);
  return context.interpolations.filter(
    (id) => id.line >= fn.line && id.line <= end,
  );
}

function touchesState(fn, fields, interpolations) {
  if (/\b(this|self)\b/.test(fn.body)) return true;
  for (const field of fields) {
    if (new RegExp(`\\b${field}\\b`).test(fn.body)) return true;
  }
  return interpolations.some((id) => fields.has(id.name));
}

// C#, Java and C++ resolve a bare call to a sibling instance method through the
// implicit this, so `A() ?? B()` is not a free function there. TypeScript and
// Rust need an explicit receiver, so a bare call is not a call on this type.
const IMPLICIT_THIS = new Set(["cs", "java", "cpp"]);

// A name may hold `$` (Java), and a call may carry type arguments: `Gen<int>()`.
function bareCall(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![.\\w$])${escaped}\\s*(?:<[^<>()]*>)?\\s*\\(`);
}

function callsSiblingMethod(fn, owner, context) {
  if (!IMPLICIT_THIS.has(context.file.lang)) return false;
  return context.functions.some(
    (other) =>
      other.name !== fn.name &&
      enclosingClass(context.spans, other) === owner &&
      !isStatic(other) &&
      !encloses(fn, other) &&
      bareCall(other.name).test(fn.body),
  );
}

function reachesInstance(fn, owner, context) {
  const interpolations = interpolationsInFn(fn, context);
  return (
    touchesState(fn, owner.fields, interpolations) ||
    callsSiblingMethod(fn, owner, context) ||
    reachesInherited(fn, owner, context)
  );
}

// A local function lives in its method's body, not on the type.
function statelessCandidate(owner, fn, functions) {
  if (owner === null || functions.some((o) => encloses(o, fn))) return false;
  return fn.name !== "constructor" && fn.name !== owner.name;
}

// An interface member, an override or a member made to be overridden keeps
// its place in the type whatever it reads: no free function can stand in.
function boundToType(fn, owner, code) {
  if (owner.kind === "interface" || isOverridable(fn)) return true;
  return overridesContract(fn, code);
}

function exempt(fn, owner, context) {
  if (isStatic(fn) || boundToType(fn, owner, context.code)) return true;
  return reachesInstance(fn, owner, context);
}

export function checkStatelessMethod({ file, config, fn, context, out }) {
  const owner = enclosingClass(context.spans, fn);
  if (!statelessCandidate(owner, fn, context.functions)) return;
  if (owner.fields === null) return;
  if (exempt(fn, owner, context)) return;
  const severity = config.presence["stateless-method"];
  push({
    out,
    file,
    line: fn.line,
    rule: "stateless-method",
    severity,
    message:
      `${fn.name}() never touches instance state ` +
      "- make it a free function",
    metric: 1,
  });
}
