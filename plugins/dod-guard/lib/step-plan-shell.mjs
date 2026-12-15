// Splits one line of a fenced shell block into commands as a shell does, so that a comment or a string runs
// nothing. step-plan-moves.mjs reads git mv from the commands, and step-plan-git-write.mjs reads git add, commit
// and push. A shell reads some text as commands that is not written as one, and that text counts too: what
// stands inside $( ) in double quotes, the script that bash -c is given, and a here-document that a shell reads.
import { SHELLS } from "./step-plan-shell-dialects.mjs";
import { isShellProgram, scriptsOf, substitutionsOf } from "./step-plan-shell-nested.mjs";

const HEREDOC_OPERATOR = /^\d*<<-?$/u;

const newCommand = (operator) => ({ operator, words: [], open: false });

// The word without its quotes, and in a double-quoted span without the escape in front of a sign it escapes.
function unquote(word, shell) {
  return word.replace(shell.span, (...args) => {
    const { double, single } = args.at(-1);
    if (double === undefined) {
      return single;
    }
    if (shell.unescapes) {
      return double.replace(shell.unescapes, "$1");
    }
    return double;
  });
}

// Splits the text into its own commands and the code nested in them, each with the shell that reads it. A quote
// left open at the end stays on `state`, since the next line is still inside the string.
function split(text, state, shell) {
  const commands = [newCommand("")];
  const nested = [];
  for (const { groups } of text.matchAll(shell.piece)) {
    if (groups.quote) {
      state.quote = groups.quote;
      commands.at(-1).open = true;
    }
    if (groups.operator) {
      commands.push(newCommand(groups.operator));
    }
    if (groups.word) {
      commands.at(-1).words.push(unquote(groups.word, shell));
      nested.push(...substitutionsOf(groups.word, shell).map((code) => [code, shell.name]));
    }
  }
  nested.push(...commands.flatMap((command) => scriptsOf(command, shell)).map((code) => [code, "posix"]));
  return { commands, nested };
}

// { commands, all }: the line's own commands, and those plus the commands of the code nested in them.
function readCommands(line, state, shell) {
  const text = `${state.quote ?? ""}${line}`;
  state.quote = "";
  const { commands, nested } = split(text, state, shell);
  const inner = nested.flatMap(([code, name]) => readCommands(code, {}, SHELLS[name]).all);
  return { commands, all: [...commands, ...inner] };
}

// ASSUMPTION: a << after a command is a here-document, though in arithmetic it is a shift, so a plan that shifts
// bits on a line of its own loses the lines up to the next line that equals the word after it.
function startHeredoc(commands, state) {
  const start = commands.find(({ operator, words }) => HEREDOC_OPERATOR.test(operator) && words.length > 0);
  if (start) {
    state.heredoc = {
      delimiter: start.words[0].replaceAll("\\", ""),
      isCode: commands.some(isShellProgram),
    };
  }
}

// A here-document's lines are text unless a shell reads them. ASSUMPTION: an indented delimiter line still ends
// it, because a plan written inside a list item indents every line of its block.
function heredocLine(line, state, shell) {
  if (line.trim() === state.heredoc.delimiter) {
    state.heredoc = null;
    return [];
  }
  if (state.heredoc.isCode) {
    return readCommands(line, state, shell).all;
  }
  return [];
}

// The commands of one line, each { operator, words, open }: the operator that leads it ("" for the first on the
// line), its words with their quotes removed, and whether a quote it opened is still open at the line's end. A
// shell name is one of posix, powershell, cmd and any. `state` carries an open quote and an open here-document
// down the lines of one block, so a reader gives one block's lines one state of its own.
function commandsOf(line, state, shellName = "any") {
  const shell = SHELLS[shellName];
  if (state.heredoc) {
    return heredocLine(line, state, shell);
  }
  const { commands, all } = readCommands(line, state, shell);
  if (shell.heredoc) {
    startHeredoc(commands, state);
  }
  return all;
}

export { commandsOf };
