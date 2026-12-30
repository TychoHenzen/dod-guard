// The evidence lines a replaced original's closure comment carries.

function issueList(numbers) {
  const named = numbers.map((number) => `#${number}`);
  if (named.length === 1) {
    return named[0];
  }
  return `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

function replacementName(nested, root, nestedName) {
  if (nested.has(root)) {
    return nestedName;
  }
  return "Superseded by";
}

function rootEvidence(deliveries, splits = [], directRoots = []) {
  const nested = new Set(splits.flatMap(({ replacements }) => replacements));
  const named = issueList(deliveries.map(({ root }) => root));
  const direct = [];
  if (splits.length > 0) {
    direct.push(`Direct replacements: ${issueList(directRoots)}.`);
  }
  return [
    ...direct,
    ...splits.map(
      ({ root, replacements }) =>
        `${replacementName(nested, root, "Nested split")} #${root}, ` +
        `whose verified replacements are ${issueList(replacements)}.`,
    ),
    ...deliveries.map(
      ({ root, pullRequest, mergeCommit }) =>
        `${replacementName(nested, root, "Nested replacement")} #${root}, ` +
        `delivered by pull request #${pullRequest} at merge commit ${mergeCommit}.`,
    ),
    `The completion evidence on ${named} matches the live pull request readback, and the queue ` +
      `decision for ${named} is complete.`,
  ];
}

export { rootEvidence };
