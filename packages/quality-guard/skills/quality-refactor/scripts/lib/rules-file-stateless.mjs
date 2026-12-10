import { lineAt } from "./offsets.mjs";
import {
  isOverridable,
  isPublic,
  isStatic,
  overridesContract,
} from "./rules-file-checks.mjs";
import { reachesInherited } from "./rules-file/inherited.mjs";
import {
  callsSiblingMethod,
  enclosingClass,
} from "./rules-file/sibling-calls.mjs";
import { encloses } from "./rules-file/state-support.mjs";
import { push } from "./violations.mjs";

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

// The interface is usually declared in another file, so the scan cannot see
// which members it names. C# makes an implicit implementation public, so a
// public method of a type with a base list is taken as one. A private or
// protected helper of that type is not.
function implementsBase(fn, owner) {
  return owner.hasBaseList && isPublic(fn);
}

// An interface member, an override or a member made to be overridden keeps
// its place in the type whatever it reads: no free function can stand in.
function boundToType(fn, owner, code) {
  if (owner.kind === "interface" || isOverridable(fn)) return true;
  return overridesContract(fn, code) || implementsBase(fn, owner);
}

function exempt(fn, owner, context) {
  if (isStatic(fn) || boundToType(fn, owner, context.code)) return true;
  return reachesInstance(fn, owner, context);
}

export function checkStatelessMethod({ file, config, fn, context, out }) {
  const owner = enclosingClass(context.owners, fn);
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
