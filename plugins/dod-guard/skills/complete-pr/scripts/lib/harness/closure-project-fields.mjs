// Finds and edits the fields of a snapshot's Project items by name, so a renamed field fails the
// test loudly instead of reading or writing whichever field happens to sit at the old index.
import { REPOSITORY } from "./closure-deliveries.mjs";

function fieldOf(entry, name) {
  const field = entry.fields.find((candidate) => candidate.name === name);
  if (!field) throw new Error(`no "${name}" field on project item #${entry.content.number}`);
  return field;
}

function statusName(entry) {
  return fieldOf(entry, "Status").value.name;
}

// The target repository's Project item for one issue. A missing item throws with the issue named,
// so the test stops instead of editing a neighbour.
function itemOf(snapshot, number) {
  const entry = snapshot.items.find(({ content }) => content.number === number && content.repository === REPOSITORY);
  if (!entry) throw new Error(`no project item for ${REPOSITORY}#${number}`);
  return entry;
}

function setField(entry, name, value) {
  fieldOf(entry, name).value = value;
}

export { fieldOf, itemOf, setField, statusName };
