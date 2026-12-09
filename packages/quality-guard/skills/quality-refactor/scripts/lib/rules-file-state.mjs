import { severityFor } from "./config.mjs";
import {
  complexityOf,
  functionLines,
  maxNesting,
} from "./rules-file-metrics.mjs";
import {
  EXPORT_KEYWORD,
  IMPLICIT_CALLERS,
  MODULE_SCOPED_LANGS,
  checkGuardStyle,
  checkMetrics,
  checkFunctionSmells,
} from "./rules-file-checks.mjs";
import { enclosingClass } from "./rules-file/sibling-calls.mjs";
import { checkStatelessMethod } from "./rules-file-stateless.mjs";
import { push } from "./violations.mjs";

// `obj.name = () => ...` or `this.name = function () {}` writes a property, so
// `name` is not a local declaration. The header match starts at the name, so
// the text before it ends with the dot (`.`, or the dot of `?.`).
const MEMBER_WRITE = /\.\s*$/;

function unusedCandidate({ file, fn, context }) {
  const from = Math.max(0, fn.headerStart - 40);
  const before = context.code.slice(from, fn.headerStart);
  const guards = [
    !MODULE_SCOPED_LANGS.has(file.lang),
    file.isTest,
    IMPLICIT_CALLERS.has(fn.name),
    EXPORT_KEYWORD.test(before),
    MEMBER_WRITE.test(before),
    enclosingClass(context.owners, fn) !== null,
  ];
  return !guards.some(Boolean);
}

function referenceCount(fn, context) {
  const references =
    context.code.match(new RegExp(`\\b${fn.name}\\b`, "g")) ?? [];
  const captureRefs = context.interpolations.filter(
    (id) => id.name === fn.name,
  ).length;
  return references.length + captureRefs;
}

function checkUnusedLocal({ file, config, fn, context, out }) {
  if (
    !unusedCandidate({ file, fn, context }) ||
    referenceCount(fn, context) > 1
  )
    return;
  const severity = config.presence["unused-local"];
  push({
    out,
    file,
    line: fn.line,
    rule: "unused-local",
    severity,
    message: `${fn.name}() is never called in this file and is not exported`,
    metric: 1,
  });
}

function checkFunction({ file, config, fn, context, out }) {
  const metrics = {
    complexity: complexityOf(fn.body, file.lang),
    length: functionLines(fn, context.starts),
    nesting: maxNesting(fn),
    params: fn.params.length,
  };
  const input = { file, config, fn, out };
  checkMetrics({ ...input, metrics });
  checkFunctionSmells({ ...input, code: context.code });
  checkGuardStyle(input);
  checkStatelessMethod({ file, config, fn, context, out });
  checkUnusedLocal({ file, config, fn, context, out });
}

export { checkFunction };
