import { sameRepository } from "./repository-identity.mjs";

// A blocker holds the group unless it is closed or is the group's own work. A blocker whose state is not
// "closed" counts as open, so an unreadable state never passes as unblocked. A queue candidate whose
// blocker list was never read is held the way a missing sub-issue list is.
export function blockerReasons(records, context) {
  const members = new Set(records.map(({ issueNumber }) => issueNumber));
  const insideGroup = (blocker) =>
    sameRepository(blocker?.repository, context.repository) && members.has(blocker?.number);
  const closed = (blocker) => String(blocker?.state).toLowerCase() === "closed";
  return records.flatMap(({ issueNumber, issue }) => {
    if (!Array.isArray(issue.blockedBy)) return [`issue #${issueNumber} blocked_by relationship missing`];
    return issue.blockedBy
      .filter((blocker) => !(closed(blocker) || insideGroup(blocker)))
      .map((blocker) => `issue #${issueNumber} is blocked by ${blocker?.repository}#${blocker?.number}`);
  });
}

