// Walks upward from planned and closed issues, closing each open parent whose sub-issues are all settled.
import { issueFor, parentNumberOf } from "../../../../lib/closure-index.mjs";
import { isOpen } from "./closure-delivery.mjs";
import { addHold, planned } from "./closure-holds.mjs";
import { settleParent } from "./closure-parent-settle.mjs";

const PARENT_WALK_LIMIT = 5;

// Walks upward from every planned close and every closed issue, closing each open
// parent whose sub-issues are all settled. A walk stops at the first parent that
// does not qualify, or after PARENT_WALK_LIMIT levels. Passes repeat until one adds
// no close: a close that a later seed finds can settle a parent an earlier seed held.
function walkParents(context) {
  const seeds = [
    ...context.closes.map(({ issue }) => issue),
    ...context.index.order.filter((number) => !isOpen(issueFor(context.index, number))),
  ];
  let holds = [];
  let added = true;
  while (added) {
    const before = context.closes.length;
    holds = walkPass(context, seeds);
    added = context.closes.length > before;
  }
  for (const hold of holds) {
    addHold(context, hold.issue, hold.reasons);
  }
}

// The parent above `current`, or null when there is none or it is closed. A parent with
// no issue record counts as open, so settleParent judges it.
function openParentOf(context, current) {
  const parent = parentNumberOf(context.index, current);
  if (parent === null) return null;
  const issue = issueFor(context.index, parent);
  return issue && !isOpen(issue) ? null : parent;
}

// Ends a walk that ran out of levels. walkPass drops the hold when the parent is planned
// or reason-held by the end of the pass.
function limitHold(state, parent) {
  if (!state.limitHolds.has(parent)) {
    state.limitHolds.set(parent, [`parent walk stopped after ${PARENT_WALK_LIMIT} levels`]);
  }
  return null;
}

// One level of a walk from `current`. Returns the next issue to climb from, or null to end the walk.
// A parent is never both planned and reason-held, since only an unplanned parent is held and a held
// one is never settled again in the same pass.
function walkStep(state, current, level) {
  const parent = openParentOf(state.context, current);
  if (parent === null || state.reasonHeld.has(parent)) return null;
  if (level > PARENT_WALK_LIMIT) return limitHold(state, parent);
  return planned(state.context, parent) ? parent : settleParent(state, parent);
}

// One walk from each seed. Holds are returned, not recorded, because a later pass may
// close the parent a hold names, so only the last pass's holds survive. A planned parent
// is stepped through while the walk is within the level limit. Past the limit it ends the
// walk with no hold, since the parent is closing anyway, and the limit still bounds a
// parent cycle. Only a reason hold or a refused close stops later seeds: a walk that runs out of levels says
// nothing about whether a shallower walk can settle the parent. A level-limit hold is
// returned only when the parent is neither closed nor reason-held by the end of the pass.
function walkPass(context, seeds) {
  const state = { context, holds: [], reasonHeld: new Set(), limitHolds: new Map() };
  for (const seed of seeds) {
    let current = seed;
    for (let level = 1; current !== null; level += 1) {
      current = walkStep(state, current, level);
    }
  }
  const limitOnly = [...state.limitHolds].filter(
    ([parent]) => !planned(context, parent) && !state.reasonHeld.has(parent),
  );
  return [...state.holds, ...limitOnly.map(([issue, reasons]) => ({ issue, reasons }))];
}

export { walkParents };
