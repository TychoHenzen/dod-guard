"""The body text of a gh command that posts an issue or pull request."""
import re
import shlex

GH_BODY_COMMAND = re.compile(r'\bgh\s+(issue|pr)\s+(create|edit|comment)\b')
HEREDOC = re.compile(r"^\$\(cat <<-?['\"]?(\w+)['\"]?\n(.*)\n\1\s*\)$", re.S)
BODY_OPTIONS = ('--body', '-b')
KINDS = {'issue': 'a GitHub issue body', 'pr': 'a GitHub pull request body'}


def heredoc_body(body):
    """The text of a body written as "$(cat <<'EOF' ... EOF)"."""
    match = HEREDOC.match(body.strip())
    if not match:
        return body
    return match.group(2)


def option_value(args, names):
    """The value of the first of names, given as "--body x" or "--body=x";
    None when none of them is there."""
    for name in names:
        for i, arg in enumerate(args):
            if arg == name:
                return ''.join(args[i + 1:i + 2])
            if arg.startswith(name + '='):
                return arg[len(name) + 1:]
    return None


def gh_body(command):
    """(target, kind, text) for the body of a gh issue or pr create, edit or
    comment command, or None. A command that does not split cleanly is let
    through."""
    match = GH_BODY_COMMAND.search(command or '')
    if not match:
        return None
    try:
        args = shlex.split(command[match.start():])
    except ValueError:
        return None
    body = option_value(args, BODY_OPTIONS)
    if body is None:
        return None
    target = 'gh %s %s' % match.groups()
    return target, KINDS[match.group(1)], heredoc_body(body)
