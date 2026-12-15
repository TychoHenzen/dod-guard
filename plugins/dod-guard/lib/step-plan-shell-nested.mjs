// The code that a shell runs without a line writing it as a command: what stands inside $( ) in double quotes,
// and the script that bash -c is given. step-plan-shell.mjs reads each as a line of commands of its own.

const SHELL_PROGRAM = /^(?:bash|sh|zsh|dash|ksh)(?:\.exe)?$/iu;
// -c, or a cluster that holds it such as -lc: the next word is the script.
const SCRIPT_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/u;
const PATH_SEPARATOR = /[/\\]/u;
const PAREN_STEP = new Map([
  ["(", 1],
  [")", -1],
]);

// The text between a $( and the ) that closes it, or to the end of the text when none does.
function insideParens(text, start) {
  let depth = 1;
  for (let at = start; at < text.length; at += 1) {
    depth += PAREN_STEP.get(text[at]) ?? 0;
    if (depth === 0) {
      return text.slice(start, at);
    }
  }
  return text.slice(start);
}

// Single quotes and a backslash before the $ keep it literal, so only a double-quoted span can run one.
function substitutionsOf(word, shell) {
  if (!shell.substitution) {
    return [];
  }
  const spans = [...word.matchAll(shell.span)].map(({ groups }) => groups.double).filter((text) => text !== undefined);
  return spans.flatMap((text) =>
    [...text.matchAll(shell.substitutionStart)].map(({ index }) => insideParens(text, index + 2)),
  );
}

// A command's words from its program on, past the $ of a prompt.
function programWords({ words }) {
  if (words[0] === "$") {
    return words.slice(1);
  }
  return words;
}

function isShellProgram(command) {
  const [program = ""] = programWords(command);
  return SHELL_PROGRAM.test(program.split(PATH_SEPARATOR).at(-1));
}

// ASSUMPTION: the word after the first -c flag is the script, even when a script file comes before it.
function scriptsOf(command, shell) {
  if (!(shell.scripts && isShellProgram(command))) {
    return [];
  }
  const [, ...args] = programWords(command);
  const flag = args.findIndex((arg) => SCRIPT_FLAG.test(arg));
  if (flag === -1) {
    return [];
  }
  return args.slice(flag + 1, flag + 2);
}

export { isShellProgram, programWords, scriptsOf, substitutionsOf };
