// How two findings of one rule compare in weight.

const SEVERITY_RANK = Object.freeze({ low: 1, medium: 2, high: 3 });

export function severityRank(severity) {
  const rank = SEVERITY_RANK[severity];
  if (rank === undefined)
    throw new Error(`unknown quality severity: ${severity}`);
  return rank;
}

export const rises = (head, base) =>
  severityRank(head.severity) > severityRank(base.severity);

export function isWorse(head, base) {
  if (rises(head, base)) return true;
  return (
    Number.isFinite(head.metric) &&
    Number.isFinite(base.metric) &&
    head.metric > base.metric
  );
}
