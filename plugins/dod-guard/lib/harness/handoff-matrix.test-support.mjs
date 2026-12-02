export const HEAD = "abc1234";
export const fullRow = { id: "R1", contract: "AC-1", path: "success-line", status: "pass", headSha: HEAD };
export const compactRow = { id: "R1", contract: "AC-1", status: "pass", observed: "the OK line printed" };
export const planned = {
  id: "R1",
  contract: "AC-1",
  path: "success-line",
  proof: "proof-ac1",
  evidence: "ev-ac1",
  expected: "an OK line",
  status: "pending",
};

export function handoff(value) {
  return ["## Implementation handoff", "", "## Acceptance matrix", "", "```json", value, "```", ""].join("\n");
}

export function compact(rows, headSha = HEAD) {
  return handoff(
    `{"headSha":${JSON.stringify(headSha)},"rows":[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]}`,
  );
}
