// The fake GitHub's replies to Project REST calls: the Project, its Status field, its items,
// and a Status write.
import { PROJECT } from "./closure-deliveries.mjs";
import { argValue, ok } from "./closure-fake-calls.mjs";

const PROJECT_BASE = `users/${PROJECT.owner}/projectsV2/${PROJECT.number}`;

function statusFieldReply() {
  const options = [
    { id: PROJECT.doneOptionId, name: { raw: "Done" } },
    { id: "option-backlog", name: { raw: "Backlog" } },
  ];
  return ok([[{ id: 1, node_id: PROJECT.statusFieldId, name: "Status", data_type: "single_select", options }]]);
}

function statusValue(name) {
  return { id: 1, name: "Status", value: { name: { raw: name } } };
}

function itemsReply(state) {
  const items = [...state.items].map(([nodeId, entry]) => ({
    id: entry.numericId,
    node_id: nodeId,
    content: { number: entry.number, repository: { full_name: entry.repository } },
    fields: [statusValue(state.statuses.get(nodeId))],
  }));
  return ok([items]);
}

function statusWrite(state, args, endpoint) {
  const numericId = Number(endpoint.slice(`${PROJECT_BASE}/items/`.length));
  const nodeId = [...state.items].find(([, entry]) => entry.numericId === numericId)?.[0];
  if (nodeId === undefined) return { status: 1, stderr: `no Project item ${numericId}`, stdout: "" };
  state.statuses.set(nodeId, argValue(args, "fields[][value]=") === PROJECT.doneOptionId ? "Done" : "Backlog");
  return ok();
}

function projectReply(state, args, endpoint) {
  if (endpoint === PROJECT_BASE) return ok({ node_id: "PVT_fixture" });
  if (endpoint.startsWith(`${PROJECT_BASE}/fields`)) return statusFieldReply();
  if (endpoint.startsWith(`${PROJECT_BASE}/items?`)) return itemsReply(state);
  return statusWrite(state, args, endpoint);
}

export { projectReply };
