"""What the prose check reads: the text a tool call is about to put in front
of a person or another agent.

Three kinds of call carry prose: writing or editing a Markdown file, posting
an issue or pull request body with gh, and sending a prompt to a subagent.
For an edit, the reader gets the changed paragraphs as they will read after
the edit, with the paragraph before each one, because a vague "it" or "that"
can only be judged against the text it points back to.
"""
import os
import re
import shlex
from dataclasses import dataclass

MARKDOWN = ('.md', '.markdown')
MAX_CHARS = 20000
# Shorter text is a heading, a one-line note or a list of names.
MIN_PROSE_WORDS = 25
CODE_BLOCK = re.compile(r'^[ \t]*(`{3,}|~{3,}).*?^[ \t]*\1[^\n]*', re.M | re.S)
WORD = re.compile(r"[A-Za-z']+")
GH_BODY_COMMAND = re.compile(r'\bgh\s+(issue|pr)\s+(create|edit|comment)\b')
HEREDOC = re.compile(r"^\$\(cat <<-?['\"]?(\w+)['\"]?\n(.*)\n\1\s*\)$", re.S)
PARAGRAPH_BREAK = '\n\n'


@dataclass
class Prose:
    target: str  # what the once-per-turn denial is counted against
    kind: str    # what the text is, in words the reader understands
    text: str    # the prose to read, with code blocks folded away


def prose_words(text):
    return len(WORD.findall(CODE_BLOCK.sub('', text)))


def folded(text):
    """The text with each code block replaced by a marker, so the reader
    spends its attention on sentences."""
    return CODE_BLOCK.sub('[code block]', text)[:MAX_CHARS]


def read_file(path):
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read()
    except OSError:
        return ''


def applied(text, edits):
    """The text after the edits, as Edit and MultiEdit apply them, and the new
    strings that landed in it."""
    landed = []
    for edit in edits:
        old, new = edit.get('old_string', ''), edit.get('new_string', '')
        if old and old in text:
            count = -1 if edit.get('replace_all') else 1
            text = text.replace(old, new, count)
        if new.strip():
            landed.append(new)
    return text, landed


def paragraph_start(text, index):
    """Where the paragraph holding index starts."""
    found = text.rfind(PARAGRAPH_BREAK, 0, index)
    return 0 if found < 0 else found + len(PARAGRAPH_BREAK)


def around(text, new):
    """The paragraphs that hold new, with the paragraph before them."""
    at = text.find(new)
    if at < 0:
        return new
    start = paragraph_start(text, at)
    if start > 0:
        start = paragraph_start(text, start - len(PARAGRAPH_BREAK))
    end = text.find(PARAGRAPH_BREAK, at + len(new))
    return text[start:end if end >= 0 else len(text)]


def edited_excerpts(path, edits):
    text, landed = applied(read_file(path), edits)
    return '\n\n[...]\n\n'.join(around(text, new) for new in landed)


def markdown_prose(tool, params):
    path = params.get('file_path') or ''
    if not path.lower().endswith(MARKDOWN):
        return None
    kind = 'the Markdown file %s' % os.path.basename(path)
    if tool == 'Write':
        return Prose(path, kind, params.get('content') or '')
    edits = params.get('edits') if tool == 'MultiEdit' else [params]
    excerpts = edited_excerpts(path, edits or [])
    return Prose(path, kind + ' (the changed paragraphs, as they will read '
                 'after the edit, with the paragraph before each)', excerpts)


def heredoc_body(body):
    """The text of a body written as "$(cat <<'EOF' ... EOF)"."""
    match = HEREDOC.match(body.strip())
    return match.group(2) if match else body


def option_value(args, names):
    for i, arg in enumerate(args):
        for name in names:
            if arg == name and i + 1 < len(args):
                return args[i + 1]
            if arg.startswith(name + '='):
                return arg[len(name) + 1:]
    return None


def gh_body(command):
    """The body text of a gh issue or pr create, edit or comment command, or
    None. A command that does not split cleanly is let through."""
    match = GH_BODY_COMMAND.search(command or '')
    if not match:
        return None
    try:
        args = shlex.split(command[match.start():])
    except ValueError:
        return None
    body = option_value(args, ('--body', '-b'))
    if body is None:
        return None
    return Prose('gh %s %s' % match.groups(), 'a GitHub %s body'
                 % ('issue' if match.group(1) == 'issue' else 'pull request'),
                 heredoc_body(body))


def agent_prompt(params):
    name = (params.get('description') or params.get('subagent_type') or '')
    return Prose('agent: ' + name[:60], 'a prompt for another AI agent',
                 params.get('prompt') or '')


def prose_of(tool, params):
    """The Prose a tool call is about to send, or None when it sends none or
    too little to judge."""
    if tool in ('Write', 'Edit', 'MultiEdit'):
        prose = markdown_prose(tool, params)
    elif tool in ('Agent', 'Task'):
        prose = agent_prompt(params)
    elif tool in ('Bash', 'PowerShell'):
        prose = gh_body(params.get('command'))
    else:
        prose = None
    if prose is None or prose_words(prose.text) < MIN_PROSE_WORDS:
        return None
    prose.text = folded(prose.text)
    return prose
