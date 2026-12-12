// ASSUMPTION: C# names a private or protected field `_camelCase`, so a bare
// `_name` that the method does not declare belongs to its type or to a base
// class. A discard (`_`, `__`) holds no letter and so never matches.
const NAME = String.raw`_+[A-Za-z]\w*`;
const UNDERSCORE_NAME = new RegExp(`^${NAME}$`);
const BARE_USE = new RegExp(String.raw`(?<![.:\w$@])${NAME}`, "g");

// Words that lead into an expression, so the name after one is a use:
// `return _x`, `out _x`, `in _items`. A declaration has a type or `var`
// before the name instead.
const EXPRESSION_WORDS = new Set([
  "return",
  "throw",
  "await",
  "in",
  "is",
  "as",
  "not",
  "and",
  "or",
  "else",
  "do",
  "case",
  "when",
  "out",
  "ref",
  "goto",
  "where",
  "select",
  "orderby",
  "by",
  "group",
  "on",
  "equals",
  "ascending",
  "descending",
]);

// Each pattern finds a name that a type, `var` or a lambda arrow declares.
// A gap is a space or tab only, so a name on the next line stays a use.
// The generic form has no `(`, `;` or `=`, so `a < b && c > _x` is no type.
// A `?` right after the type makes it nullable (`int? _a`), and it is the
// first half of a ternary too (`c? _a : _b`), so `nullable` marks the match
// that declaredByShape keeps only where a declarator can end.
const DECLARATIONS = [
  new RegExp(
    String.raw`\b(?<word>\w+)(?<nullable>\?)?[ \t]+(?<name>${NAME})\b`,
    "g",
  ),
  new RegExp(
    String.raw`\w[ \t]*<[\w.,\s<>?\[\]]*>(?<nullable>\?)?[ \t]+(?<name>${NAME})\b`,
    "g",
  ),
  new RegExp(
    String.raw`\](?<nullable>\?)?[ \t]+(?<name>${NAME})\b`,
    "g",
  ),
  new RegExp(String.raw`(?<![.\w$])(?<name>${NAME})\s*=>`, "g"),
];

// What follows a declared name: `= v`, the end of a statement, the next
// declarator or parameter, the `)` that closes a list, or `in` of a foreach.
// ASSUMPTION: a ternary branch that starts with an unspaced `?` and assigns
// (`c? _a = 1 : 2`) is too rare to tell apart from `int? _a = 1`.
const DECLARATOR_END = /^\s*(?:=(?![=>])|[;,)]|in\b)/;

// `(_a, _b) => ...` and `var (_a, _b) = ...` list names with no type.
const NAME_LISTS = [/\(([^()]*)\)\s*=>/g, /\bvar\s*\(([^()]*)\)/g];

function listedNames(body, pattern) {
  return [...body.matchAll(pattern)].flatMap((match) =>
    match[1]
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => UNDERSCORE_NAME.test(entry)),
  );
}

function endsDeclarator(body, match) {
  return DECLARATOR_END.test(body.slice(match.index + match[0].length));
}

function declaredByShape(body, pattern) {
  return [...body.matchAll(pattern)]
    .filter((match) => !EXPRESSION_WORDS.has(match.groups.word))
    .filter((match) => !match.groups.nullable || endsDeclarator(body, match))
    .map((match) => match.groups.name);
}

function parameterName(param) {
  const [declared] = param.split("=");
  return declared.match(new RegExp(`(${NAME})\\s*$`))?.[1];
}

/** Underscore names the method brings in itself: parameters and locals. */
function declaredNames(fn) {
  return new Set([
    ...fn.params.map(parameterName).filter(Boolean),
    ...DECLARATIONS.flatMap((pattern) => declaredByShape(fn.body, pattern)),
    ...NAME_LISTS.flatMap((pattern) => listedNames(fn.body, pattern)),
  ]);
}

// A name after a dot in an interpolation carries the word before the dot, as
// strip-captures reads it. `this` and `base` lead to the object's own fields.
const OWN_RECEIVERS = new Set(["this", "base"]);

function isOwnUse(id) {
  return id.qualifier === undefined || OWN_RECEIVERS.has(id.qualifier);
}

/**
 * Bare `_name` uses in the body and in string interpolations that the method
 * does not declare. A name after a dot belongs to another object, unless the
 * dot follows `this` or `base`.
 */
export function undeclaredFieldUses(fn, interpolations) {
  const declared = declaredNames(fn);
  const used = [
    ...[...fn.body.matchAll(BARE_USE)].map((match) => match[0]),
    ...interpolations
      .filter(isOwnUse)
      .map((id) => id.name)
      .filter((name) => UNDERSCORE_NAME.test(name)),
  ];
  return used.filter((name) => !declared.has(name));
}
