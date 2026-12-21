// The evidence lines a replaced original's closure comment carries.

function issueList(numbers) {
  const named = numbers.map((number) => `#${number}`);
  if (named.length === 1) {
    return named[0];
  }
  return `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
}

function rootEvidence(deliveries) {
  const named = issueList(deliveries.map(({ root }) => root));
  return [
    ...deliveries.map(
      ({ root, pullRequest, mergeCommit }) =>
        `Superseded by #${root}, delivered by pull request #${pullRequest} at merge commit ${mergeCommit}.`,
    ),
    `The completion evidence on ${named} matches the live pull request readback, and the queue ` +
      `decision for ${named} is complete.`,
  ];
}

export { rootEvidence };
