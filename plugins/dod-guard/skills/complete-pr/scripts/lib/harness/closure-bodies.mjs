// Issue and comment bodies for closure snapshots: a handoff that quotes record markers, a delivery
// root's supersedes record, and the epic's acceptance criteria.
import { RECORD_KINDS } from "../closure-records.mjs";

// A handoff comment that quotes record markers mid-text in each form a handoff or
// review uses: inline code, a fenced copy, and the heading and marker on their own
// lines under another heading. It is never a record of either kind.
function quotingComment(id, kinds = ["completion", "closure"]) {
  const body = ["## Implementation handoff", "", "Task T1 changed the closure helper.", ""];
  for (const kind of kinds) {
    const { heading, marker } = RECORD_KINDS[kind];
    body.push(
      `The helper writes \`${marker}\` under \`${heading}\`.`,
      "",
      "```text",
      heading,
      "",
      marker,
      "```",
      "",
      "### Quoted record",
      "",
      heading,
      "",
      marker,
      "",
    );
  }
  return { id, body: body.join("\n") };
}

function supersedesBody(numbers) {
  return [
    "## Outcome",
    "",
    "Delivery root.",
    "",
    "## Implementation notes",
    "",
    "### supersedes",
    "",
    "```json",
    JSON.stringify(numbers),
    "```",
    "",
  ].join("\n");
}

function epicBody({ uncheckedOwn = false } = {}) {
  const criteria = [
    "- [ ] Every retained rule is sourced (#775)",
    "- [ ] One severity vocabulary (#776)",
    "- [ ] Rule boundaries reconciled (#777)",
    "- [ ] Migration proven across reports (#778)",
  ];
  if (uncheckedOwn) criteria.push("- [ ] Publish the migration note");
  return ["## Outcome", "", "Clean Code is the authority.", "", "## Acceptance criteria", "", ...criteria, ""].join(
    "\n",
  );
}

export { epicBody, quotingComment, supersedesBody };
