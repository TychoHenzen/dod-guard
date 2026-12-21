// Brace depth at an offset, where a namespace or module block does not count.
const CONTAINER_BLOCK = /\b(?:namespace|mod|package)\s+[\w.:]*\s*\{/g;

function containerOpens(code) {
  const opens = new Set();
  CONTAINER_BLOCK.lastIndex = 0;
  let match = CONTAINER_BLOCK.exec(code);
  while (match !== null) {
    opens.add(match.index + match[0].length - 1);
    match = CONTAINER_BLOCK.exec(code);
  }
  return opens;
}

function advanceDepth({ code, state, skip, offset }) {
  while (state.cursor < offset) {
    updateDepth({ ch: code[state.cursor], state, skip, cursor: state.cursor });
    state.cursor += 1;
  }
  return state.depth;
}

function updateDepth({ ch, state, skip, cursor }) {
  if (ch === "{") {
    const ignored = skip.has(cursor);
    state.stack.push(ignored);
    state.depth += !ignored;
  }
  if (ch === "}" && state.stack.pop() === false) {
    state.depth -= 1;
  }
}

export function depthTracker(code) {
  const state = { cursor: 0, depth: 0, stack: [] };
  const skip = containerOpens(code);
  return (offset) => advanceDepth({ code, state, skip, offset });
}
