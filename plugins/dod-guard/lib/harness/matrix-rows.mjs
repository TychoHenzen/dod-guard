// Shared so each matrix rule test starts from the same fully covered matrix and varies only row 1.
import { ACCEPTANCE_MATRIX_PATHS } from "../matrix-path-coverage.mjs";

export function matrixRows({ status = "pass", headSha, first = {} }) {
  return ACCEPTANCE_MATRIX_PATHS.map((path, index) => {
    const n = index + 1;
    const row = {
      id: `row-${n}`,
      contract: `AC-${n}`,
      path,
      proof: `proof-${n}`,
      expected: `expected-${n}`,
      observed: `observed-${n}`,
      status,
      evidence: `ev-${n}`,
      headSha,
    };
    if (n === 1) {
      return { ...row, ...first };
    }
    return row;
  });
}
