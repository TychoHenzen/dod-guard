const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u;

function startHunk(state, hunk) {
  state.oldLine = Number(hunk[1]);
  state.oldLeft = Number(hunk[2] ?? 1);
  state.finalLine = Number(hunk[3]);
  state.newLeft = Number(hunk[4] ?? 1);
}

const FINAL_SIDE = new Set(["+", " "]);
const OLD_SIDE = new Set(["-", " "]);

function advanceHunk(state, marker) {
  if (FINAL_SIDE.has(marker)) {
    state.finalLine += 1;
    state.newLeft -= 1;
  }
  if (OLD_SIDE.has(marker)) {
    state.oldLine += 1;
    state.oldLeft -= 1;
  }
}

function addLine(lines, file, number) {
  if (file) {
    lines.get(file).add(number);
  }
}

// Inside a hunk only the first character classifies a line, so an added `++i;`
// is content, not a header.
function recordHunkLine(state, line, changed) {
  const marker = line[0];
  if (marker === "+") {
    addLine(changed.added, state.file, state.finalLine);
  }
  if (marker === "-") {
    addLine(changed.removed, state.file, state.oldLine);
  }
  advanceHunk(state, marker);
}

export { HUNK_HEADER, recordHunkLine, startHunk };
