"""What the prose check reads: the text a tool call is about to put in front
of a person or another agent.

Three kinds of call carry prose: writing or editing a Markdown file
(gate_edits.py), posting an issue or pull request body with gh (gate_gh.py),
and sending a prompt to a subagent.
"""
import os
from dataclasses import dataclass

from gate_edits import edited_excerpts
from gate_gh import gh_body
from gate_text import CODE_BLOCK, prose_words

MARKDOWN = ('.md', '.markdown')
MAX_CHARS = 20000
# Shorter text is a heading, a one-line note or a list of names.
MIN_PROSE_WORDS = 25
EDIT_NOTE = (' (the changed paragraphs, as they will read after the edit, '
             'with the paragraph before each)')


@dataclass
class Prose:
    target: str  # what the once-per-turn denial is counted against
    kind: str    # what the text is, in words the reader understands
    text: str    # the prose to read, with code blocks folded away


def folded(text):
    """The text with each code block replaced by a marker, so the reader
    spends its attention on sentences."""
    return CODE_BLOCK.sub('[code block]', text)[:MAX_CHARS]


def edits_of(tool, params):
    if tool == 'MultiEdit':
        return params.get('edits') or []
    return [params]


def markdown_prose(tool, params):
    path = params.get('file_path') or ''
    if not path.lower().endswith(MARKDOWN):
        return None
    kind = 'the Markdown file %s' % os.path.basename(path)
    if tool == 'Write':
        return Prose(path, kind, params.get('content') or '')
    excerpts = edited_excerpts(path, edits_of(tool, params))
    return Prose(path, kind + EDIT_NOTE, excerpts)


def agent_prompt(_tool, params):
    name = params.get('description') or params.get('subagent_type') or ''
    return Prose('agent: ' + name[:60], 'a prompt for another AI agent',
                 params.get('prompt') or '')


def command_body(_tool, params):
    found = gh_body(params.get('command'))
    if found is None:
        return None
    return Prose(*found)


def no_prose(_tool, _params):
    return None


READERS = {'Write': markdown_prose, 'Edit': markdown_prose,
           'MultiEdit': markdown_prose, 'Agent': agent_prompt,
           'Task': agent_prompt, 'Bash': command_body,
           'PowerShell': command_body}


def prose_of(tool, params):
    """The Prose a tool call is about to send, or None when it sends none or
    too little to judge."""
    prose = READERS.get(tool, no_prose)(tool, params)
    if prose is None or prose_words(prose.text) < MIN_PROSE_WORDS:
        return None
    prose.text = folded(prose.text)
    return prose
