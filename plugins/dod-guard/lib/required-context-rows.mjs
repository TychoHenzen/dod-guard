// Holds the rows of a `## Preflight checkpoint` to the contexts the base branch's protection requires, so a
// record that claims one row per required context cannot leave one out or keep a row protection does not list.
// Pure; the caller reads the protection, because this file makes no GitHub call.
import { isPlainObject } from "./handoff-values.mjs";
import { hasContextName } from "./preflight-checkpoint.mjs";

const NONE_REQUIRED =
  "the base branch's protection lists no required checks, so the preflight checkpoint has none to be complete against";

// The names a protection read lists, by the rule submit-draft-pr writes the rows by: each
// checks[].context, and the contexts list only when checks is empty. A saved error body such as
// "Branch not protected" names nothing, so it reads as a base branch that requires no checks.
function requiredContexts(protection) {
  const { checks, contexts } = protection ?? {};
  let named = contexts;
  if (Array.isArray(checks) && checks.length > 0) {
    named = checks.map((check) => check?.context);
  }
  if (!Array.isArray(named)) {
    return [];
  }
  return [...new Set(named.filter((name) => typeof name === "string" && name !== ""))];
}

// Rows that are not objects with a context name are left out, because checkpointRemainder
// already names them as malformed and a second line would double-count them.
function rowContexts(rows) {
  return [...new Set(rows.filter((row) => isPlainObject(row) && hasContextName(row)).map((row) => row.context))];
}

// Returns the remainder lines for the rows against the protection: each required context with no row,
// then each row for a context the protection does not require.
function requiredContextRemainder(rows, protection) {
  const required = requiredContexts(protection);
  if (required.length === 0) {
    return [NONE_REQUIRED];
  }
  const recorded = rowContexts(rows);
  return [
    ...required
      .filter((context) => !recorded.includes(context))
      .map((context) => `required context ${context} has no row in the preflight checkpoint`),
    ...recorded
      .filter((context) => !required.includes(context))
      .map((context) => `preflight checkpoint has a row for ${context}, which the base branch does not require`),
  ];
}

export { requiredContextRemainder };
