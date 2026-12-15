// Splits one line of a fenced shell block into commands as a shell does, so that a comment or a string runs
// nothing. step-plan-moves.mjs reads git mv from the commands, and step-plan-git-write.mjs reads git add, commit
// and push. A shell reads some text as commands that is not written as one, and that text counts too: what
// stands inside $( ) in double quotes, the script that bash -c is given, and a here-document that a shell reads.

// A here-document or a redirect leads its own command, so the word after it is its target or delimiter.
const OPERATOR = String.raw`(?<operator>\d*(?:<<-|[<>]+)(?:&\d+)?|&&|\|\||[;&|()])`;
const COMMENT_LINE = String.raw`^\s*(?:::|@?[Rr][Ee][Mm](?!\S))`;
const REGEX_SIGNS = /[\\^$.*+?()[\]{}|/-]/gu;
const HEREDOC_OPERATOR = /^\d*<<-?$/u;
const SHELL_PROGRAM = /^(?:bash|sh|zsh|dash|ksh)(?:\.exe)?$/iu;
// -c, or a cluster that holds it such as -lc: the next word is the script.
const SCRIPT_FLAG = /^-[A-Za-z]*c[A-Za-z]*$/u;
const SINGLE_TEXT = "[^']*";
const PATH_SEPARATOR = /[/\\]/u;
const PAREN_STEP = new Map([
  ["(", 1],
  [")", -1],
]);

// What each shell starts a comment with, which sign escapes the next character and which quotes it has.
// `any` is the permissive reading that step-plan-moves.mjs has always used: every comment sign counts, both
// quotes count, and it reads none of the text that a shell runs but a line does not write as a command.
const DEFAULTS = {
  single: true,
  quotedEscape: true,
  unescape: null,
  substitution: false,
  scripts: false,
  heredoc: false,
};
const SPECS = {
  posix: {
    comment: "#",
    escape: "\\",
    unescape: String.raw`["\\$\x60]`,
    substitution: true,
    scripts: true,
    heredoc: true,
  },
  powershell: { comment: "#", escape: "`", unescape: ".", substitution: true, scripts: true },
  cmd: { comment: COMMENT_LINE, escape: "^", single: false, quotedEscape: false, scripts: true },
  any: { comment: `#|${COMMENT_LINE}`, escape: "\\" },
};

const regexSource = (text) => text.replace(REGEX_SIGNS, String.raw`\$&`);

function only(condition, text) {
  if (condition) {
    return text;
  }
  return "";
}

// What a double-quoted string holds: a string has no escape in cmd, and the escape keeps a quote in elsewhere.
function stringBody(shell, sign) {
  if (shell.quotedEscape) {
    return `(?:${sign}.|[^"${sign}])*`;
  }
  return '[^"]*';
}

function compile(name, spec) {
  const shell = { ...DEFAULTS, ...spec, name };
  const sign = regexSource(shell.escape);
  const quotes = `"${only(shell.single, "'")}`;
  const body = stringBody(shell, sign);
  const word = String.raw`(?<word>(?:"${body}"${only(shell.single, `|'${SINGLE_TEXT}'`)}|${sign}(?:.|$)|[^\s;&|()<>${quotes}${sign}])+)`;
  const pieces = [`(?<comment>(?:${shell.comment}).*)`, OPERATOR, word, String.raw`(?<quote>[${quotes}])[^\n]*`];
  const span = `"(?<double>${body})"${only(shell.single, `|'(?<single>${SINGLE_TEXT})'`)}`;
  return {
    ...shell,
    piece: new RegExp(pieces.join("|"), "gu"),
    span: new RegExp(span, "gu"),
    unescapes: shell.unescape && new RegExp(`${sign}(${shell.unescape})`, "gu"),
    substitutionStart: new RegExp(String.raw`(?<!${sign})\$\(`, "gu"),
  };
}

const SHELLS = Object.fromEntries(Object.entries(SPECS).map(([name, spec]) => [name, compile(name, spec)]));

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

export { commandsOf, programWords };
