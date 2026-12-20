// Builds the shared read context of a closure plan from a queue snapshot.
import { indexSnapshot, preflightHolds } from "../../../../lib/closure-index.mjs";
import { rootsNaming, supersedesRecords } from "../../../../lib/supersedes-record.mjs";
import { archivedRoots } from "./closure-archived.mjs";
import { createOnceDone } from "./closure-await-done.mjs";
import { judgeDelivery } from "./closure-delivery.mjs";
import { mergeHolds } from "./closure-holds.mjs";

// An archived root is judged against the snapshot that lists it, every other issue against the
// snapshot proper, so an archived sub-issue still leaves its open parent held.
function memoDelivery(index, archived) {
  const deliveries = new Map();
  const indexJudging = (number) => {
    if (archived.numbers.has(number)) {
      return archived.index;
    }
    return index;
  };
  return (number) => {
    if (!deliveries.has(number)) {
      deliveries.set(number, judgeDelivery(indexJudging(number), number));
    }
    return deliveries.get(number);
  };
}

function createContext(snapshot) {
  const index = indexSnapshot(snapshot);
  const archived = archivedRoots(snapshot);
  const delivery = memoDelivery(index, archived);
  const { roots: listed, unreadable: unreadableListed, errors: rootErrors } = supersedesRecords(index);
  const roots = new Map([...listed, ...archived.roots]);
  const unreadable = new Map([...unreadableListed, ...archived.unreadable]);
  const rootsOf = (original) => rootsNaming(roots, original);
  const unreadableRootsOf = (original) => rootsNaming(unreadable, original);
  // Indexing problems and unsafe relations are holds before any rule runs. A held issue is never
  // closed or set Done because admitClose and admitWrite refuse it, so no rule checks holds itself.
  const holds = mergeHolds([...index.problems, ...rootErrors, ...preflightHolds(index)]);
  return {
    index,
    delivery,
    deliveryOnceDone: createOnceDone(snapshot),
    roots,
    rootsOf,
    unreadableRootsOf,
    closes: [],
    holds,
  };
}

export { createContext };
