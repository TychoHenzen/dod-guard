// The code that a shell runs without a line writing it as a command: what stands inside $( ) in double quotes,
// and the script that bash -c is given. step-plan-shell.mjs reads each as a line of commands of its own.

const SHELL_PROGRAM = /^(?:bash|sh|zsh|dash|ksh)(?:\.exe)?$/iu;
// -c, or a cluster that holds it such as -lc: the next word is the script.
const SCRIPT_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/u;
const PATH_SEPARATOR = /[/\\]/u;
const QUOTE_SIGNS = `"'`;
const PAREN_STEP = new Map([
  ["(", 1],
  [")", -1],
]);

// The quote that the text stands in after one more character: "" for none. A quote sign opens a quote of its own
// kind and the same sign closes it, while the other kind of sign inside it is only text.
function quoteAfter(quote, char) {
  if (quote === "" && QUOTE_SIGNS.includes(char)) {
    return char;
  }
  if (char === quote) {
    return "";
  }
  return quote;
}

// Two steps over an escape sign, which protects the character after it, and one over any other. A single quote
// has no escape, so a backslash there is text.
function stepOf(char, quote, shell) {
  if (char === shell.escape && quote !== "'") {
    return 2;
  }
  return 1;
}

// The characters from `start` that a shell reads as signs, each with the quote it stands in: not a quote sign, and
// not text in single quotes. A protected character is skipped with its escape sign.
function* signs(text, start, shell) {
  let quote = "";
  for (let at = start; at < text.length; at += stepOf(text[at], quote, shell)) {
    const next = quoteAfter(quote, text[at]);
    if (quote !== "'" && next === quote) {
      yield { at, char: text[at], quote };
    }
    quote = next;
  }
}

// The text between a $( and the ) that closes it, or to the end of the text when none does. A ) that a quote
// holds closes nothing. What stands inside the parentheses is a text of its own, so its quotes start afresh.
function insideParens(text, start, shell) {
  let depth = 1;
  for (const { at, char, quote } of signs(text, start, shell)) {
    if (quote === "") {
      depth += PAREN_STEP.get(char) ?? 0;
    }
    if (depth === 0) {
      return text.slice(start, at);
    }
  }
  return text.slice(start);
}

// Where the first $( that a double quote holds starts at or after `from`, or -1. Single quotes and a backslash
// before the $ keep it literal, so only a double-quoted span can run one.
function substitutionAt(word, from, shell) {
  const start = [...signs(word, 0, shell)].find(
    ({ at, char, quote }) => at >= from && char === "$" && quote === '"' && word[at + 1] === "(",
  );
  return start?.at ?? -1;
}

// The code of each $( ) in the word. A substitution inside another is left to the reader of the outer one.
function substitutionsOf(word, shell) {
  const codes = [];
  let at = -1;
  if (shell.substitution) {
    at = substitutionAt(word, 0, shell);
  }
  while (at !== -1) {
    const code = insideParens(word, at + 2, shell);
    codes.push(code);
    at = substitutionAt(word, at + 2 + code.length, shell);
  }
  return codes;
}

// A command's words from its program on, past the $ of a prompt.
function programWords({ words }) {
  if (words[0] === "$") {
    return words.slice(1);
  }
  return words;
}

function isShellWord(word) {
  return SHELL_PROGRAM.test(word.split(PATH_SEPARATOR).at(-1));
}

// ASSUMPTION: a command runs a shell when any of its words is one, as in sudo bash, env bash and docker exec -i c
// bash. A word that only names a shell, as in echo bash, counts too: the refused error is the safe one, and the
// list of programs that wrap another has no end.
function runsShell(command) {
  return programWords(command).some(isShellWord);
}

// ASSUMPTION: the word after the first -c flag that follows the shell is the script, even when a script file comes
// before it.
function scriptsOf(command, shell) {
  const words = programWords(command);
  const program = words.findIndex(isShellWord);
  if (!shell.scripts || program === -1) {
    return [];
  }
  const args = words.slice(program + 1);
  const flag = args.findIndex((arg) => SCRIPT_FLAG.test(arg));
  if (flag === -1) {
    return [];
  }
  return args.slice(flag + 1, flag + 2);
}

export { programWords, runsShell, scriptsOf, substitutionsOf };
