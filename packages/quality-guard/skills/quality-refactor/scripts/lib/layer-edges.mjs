// Findings for dependencies between two placed packages.

import { packageEdges } from "./package-graph.mjs";

function reaches({ start, goal, edges }) {
  const seen = new Set([start]);
  for (const current of seen) {
    if (current === goal) { return true; }
    edges
      .filter(({ from }) => from === current)
      .forEach(({ to }) => seen.add(to));
  }
  return false;
}

function edgeProblem({ from, to, ends, level }) {
  const subject = `${from.name} depends on ${to.name}`;
  if (ends === undefined) {
    return {
      rule: "layer-undeclared",
      message: `${subject}, but packageLayers does not place both`,
    };
  }
  if (ends.to.level > ends.from.level) {
    return {
      rule: "layer-direction",
      message:
        `${subject}, which points up from layer "${ends.from.layer}" ` +
        `to layer "${ends.to.layer}"`,
    };
  }
  const isLevel = ends.to.level === ends.from.level;
  if (isLevel && reaches({ start: to, goal: from, edges: level })) {
    return {
      rule: "layer-cycle",
      message: `${subject}, which depends back on ${from.name}`,
    };
  }
}

// A loop across layers always holds a dependency that points up, which has its
// own finding, so only loops inside one layer are searched.
export function edgeFindings(packages, placement) {
  const edges = packageEdges(packages).map((edge) => ({
    ...edge,
    ends: placement.placeEdge(edge.from.name, edge.to.name),
  }));
  const level = edges.filter(
    ({ ends }) => ends !== undefined && ends.from.level === ends.to.level,
  );
  return edges.flatMap((edge) => {
    const problem = edgeProblem({ ...edge, level });
    if (problem === undefined) { return []; }
    return [{ rel: edge.from.rel, line: edge.line, ...problem }];
  });
}
