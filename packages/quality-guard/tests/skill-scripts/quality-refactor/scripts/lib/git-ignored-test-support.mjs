// Every six-line window of this 12-line function is distinct and holds no
// bare brace, so an exact copy of it in a second file is a duplicate-block
// finding.
export const TWELVE_LINE_FUNCTION = `export function total(items) {
  const first = items[0] ?? 0;
  const second = items[1] ?? 0;
  const third = items[2] ?? 0;
  const fourth = items[3] ?? 0;
  const sum = first + second + third + fourth;
  const scaled = sum * items.length;
  const offset = scaled - first;
  const ratio = offset / (second || 1);
  const rounded = Math.round(ratio);
  return rounded + third + fourth;
}
`;

// What a repository's .gitignore holds in these tests: the scratch folder
// from the issue's report.
export const IGNORE_REPORTS = "reports/\n";
