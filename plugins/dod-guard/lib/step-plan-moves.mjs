// A plan that runs git mv changes both paths, and the build refuses any changed path no File line names,
// so the proof must see the moves. It never refuses a plan over a guess: a line is split as a shell splits
// it, so a comment or a string runs nothing, and a move whose real paths the text does not give is skipped.

// One piece of a line: a comment, which in cmd is a REM or :: line; an operator or redirect; a word, its
// quoted spans and backslash pairs whole; or a quote still open at the end of the line.
const SHELL_PIECE = new RegExp(
  [
    String.raw`(?<comment>(?:#|^\s*(?:::|@?[Rr][Ee][Mm](?!\S))).*)`,
    String.raw`(?<operator>\d*[<>]+(?:&\d+)?|&&|\|\||[;&|()])`,
    String.raw`(?<word>(?:"(?:\\.|[^"\\])*"|'[^']*'|\\(?:.|$)|[^\s;&|()<>"'\\])+)`,
    String.raw`(?<quote>["'])[^\n]*`,
  ].join("|"),
  "gu",
);
const QUOTED_SPAN = /(?<quote>["'])(?<inner>.*?)\k<quote>/gu;
// What a command can follow: a prompt, a shell keyword, or the operator that starts it. A redirect or ) is
// not one, so neither a redirect's target nor what follows ) is read.
const BEFORE_COMMAND = new Set(["$", "{", "if", "then", "else", "do", "&&", "||", ";", "&", "|", "("]);
const CHANGES_FOLDER = /^(?:cd|chdir|pushd|sl|set-location|push-location)$/iu;
const DRY_RUN = /^(?:--dry-run|-[a-z]*n[a-z]*)$/u;
// Only these make a literal path: no sign a shell reads as a variable, glob or substitution. A leading ~ is a
// home folder, and a lone backslash continues the line. A space counts when a quoted word holds it, as in
// "docs/old name.md", because a File line can name such a path in quotes. commandsOf has dropped the quotes by
// now, and outside quotes a space is only a backslash escape, whose path the proof does not read, so a space
// that follows a backslash is no literal. A path never starts with a space.
const LITERAL_PATH = /^(?!~|\\$| )(?:[\p{L}\p{M}\p{N}._+@=,:#~()\\/-]| (?<!\\ ))+$/u;
const TRAILING_SLASHES = /[/\\]+$/u;
const PATH_SEPARATOR = /[/\\]/u;

// The words of each command on the line, each led by its operator. A quote left open stays on the fence,
// because the next line is still inside the string.
function commandsOf(text, fence) {
  const commands = [[]];
  for (const { groups } of text.matchAll(SHELL_PIECE)) {
    if (groups.quote) {
      fence.quote = groups.quote;
      commands.pop();
    }
    if (groups.operator) {
      commands.push([groups.operator]);
    }
    if (groups.word) {
      commands.at(-1).push(groups.word.replace(QUOTED_SPAN, "$<inner>"));
    }
  }
  return commands;
}

// A lone -- ends the flags, so a word after it that starts with - is a path.
function operandsOf(words) {
  const flagsEnd = [...words, "--"].indexOf("--");
  const head = words.slice(0, flagsEnd);
  const isFlag = (word) => word.startsWith("-");
  const operands = [...head.filter((word) => !isFlag(word)), ...words.slice(flagsEnd + 1)];
  return { flags: head.filter(isFlag), operands };
}

// A dry run moves nothing, and one operand or a path that is not literal leaves the move unknown.
function isReadable({ flags, operands }) {
  const isDryRun = flags.some((flag) => DRY_RUN.test(flag));
  return !isDryRun && operands.length > 1 && operands.every((operand) => LITERAL_PATH.test(operand));
}

// Several sources, a trailing slash or `.` make the destination a folder.
function pathsMoved(operands) {
  const sources = operands.slice(0, -1);
  const destination = operands.at(-1);
  const isFolder = sources.length > 1 || destination === "." || TRAILING_SLASHES.test(destination);
  if (!isFolder) {
    return [{ from: sources[0], to: destination }];
  }
  const folder = destination.replace(TRAILING_SLASHES, "");
  return sources.map((from) => ({ from, to: `${folder}/${from.split(PATH_SEPARATOR).filter(Boolean).at(-1)}` }));
}

// After a cd, git reads its paths from a folder the proof does not follow, so the fence's later moves are
// skipped. ASSUMPTION: each fence starts at the repository root, which File lines are relative to.
function movesRun(words, fence) {
  const [name, subcommand, ...args] = words.slice(words.findIndex((word) => !BEFORE_COMMAND.has(word)));
  fence.leftRoot ||= CHANGES_FOLDER.test(name);
  if (`${name} ${subcommand}` !== "git mv" || fence.leftRoot) {
    return [];
  }
  return [operandsOf(args)].filter(isReadable).flatMap(({ operands }) => pathsMoved(operands));
}

// Every git mv on the line counts, since one left unread would pass a plan the build then refuses. `fence`
// holds what one fenced block hands to its later lines: an open quote and a change of folder.
function movesOf(line, fence = {}) {
  const text = `${fence.quote ?? ""}${line}`;
  fence.quote = "";
  return commandsOf(text, fence).flatMap((words) => movesRun(words, fence));
}

export { movesOf };
