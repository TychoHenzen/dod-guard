// In-place edits to the Project item pages. Each one finds an item by its node
// id, so a departure or variant changes the value it names and nothing else.

function itemOf(pages, nodeId) {
  return pages.flat().find((item) => item.node_id === nodeId);
}

export function setStatus(pages, nodeId, value) {
  const entry = itemOf(pages, nodeId);
  entry.fields.find((field) => field.name === "Status").value = value;
}

export function withoutKey(pages, nodeId, key) {
  delete itemOf(pages, nodeId).content[key];
}

// One Project field of one item in the values pages, so a departure can change
// that value in place.
export function fieldOf(pages, nodeId, name) {
  return itemOf(pages, nodeId).fields.find((field) => field.name === name);
}

export { itemOf };
