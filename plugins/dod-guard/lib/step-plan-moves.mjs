// A plan that runs git mv changes both paths, and the build refuses any changed path no File line names,
// so the proof must see the moves. A command whose paths are not literal yields no move, so the proof
// never refuses a plan over a guess.

// git in command position, as step-plan-parse.mjs reads a git write.
const GIT_MV = /(?:^|&&|\|\||[;|(])\s*(?:\$\s+)?git\s+mv\s+/gu;
// What ends a command, or else a word with its quoted spans whole. A redirect ends it too, because
// neither its file descriptor nor its target is a path that moves.
const SHELL_PIECE = /(?<end>\d*[<>]|[;&|)#])|(?<word>(?:"[^"]*"|'[^']*'|[^\s;&|)#<>"'])+)/gu;
const QUOTED_SPAN = /(?<quote>["'])(?<inner>.*?)\k<quote>/gu;
const DRY_RUN = /^(?:--dry-run|-[a-z]*n[a-z]*)$/u;
// A variable, glob or substitution, or the lone backslash of a command that continues on the next line.
const NOT_LITERAL = /[$`*?[\]{}]|^\\$/u;
const TRAILING_SLASHES = /[/\\]+$/u;
const PATH_SEPARATOR = /[/\\]/u;

function wordsOf(text) {
  const words = [];
  for (const { groups } of text.matchAll(SHELL_PIECE)) {
    if (groups.end) {
      break;
    }
    words.push(groups.word.replace(QUOTED_SPAN, "$<inner>"));
  }
  return words;
}

// A lone -- ends the flags, so a word after it that starts with - is a path.
function operandsOf(text) {
  const words = wordsOf(text);
  const flagsEnd = [...words, "--"].indexOf("--");
  const head = words.slice(0, flagsEnd);
  const isFlag = (word) => word.startsWith("-");
  const operands = [...head.filter((word) => !isFlag(word)), ...words.slice(flagsEnd + 1)];
  return { flags: head.filter(isFlag), operands };
}

function pathsMoved(operands) {
  if (operands.length < 2 || operands.some((operand) => NOT_LITERAL.test(operand))) {
    return [];
  }
  const sources = operands.slice(0, -1);
  const destination = operands.at(-1);
  if (sources.length === 1 && !TRAILING_SLASHES.test(destination)) {
    return [{ from: sources[0], to: destination }];
  }
  const folder = destination.replace(TRAILING_SLASHES, "");
  return sources.map((from) => ({ from, to: `${folder}/${from.split(PATH_SEPARATOR).filter(Boolean).at(-1)}` }));
}

// Every git mv on the line counts, since one left unread would pass a plan the build then refuses.
function movesOf(line) {
  return [...line.matchAll(GIT_MV)].flatMap((command) => {
    const { flags, operands } = operandsOf(line.slice(command.index + command[0].length));
    if (flags.some((flag) => DRY_RUN.test(flag))) {
      return [];
    }
    return pathsMoved(operands);
  });
}

export { movesOf };
