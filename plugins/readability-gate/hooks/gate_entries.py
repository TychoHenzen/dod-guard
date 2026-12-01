"""Single entries of a Claude Code transcript: which ones the owner typed,
which ones start a turn, and the text of the assistant's messages."""
import re

# Typed-looking user entries that the owner did not actually write.
NOT_OWNER_PREFIXES = (
    'Base directory for this skill',
    'Stop hook feedback',
    'This session is being continued',
    'A session-scoped Stop hook',
    '[Request interrupted',
    'Caveat:',
)
INJECTED = re.compile(r'<(budget|system-reminder)[^>]*>.*?</\1[^>]*>', re.S)
COMMAND_NAME = re.compile(r'<command-name>(.*?)</command-name>', re.S)
COMMAND_ARGS = re.compile(r'<command-args>(.*?)</command-args>', re.S)


def is_main_user_entry(entry):
    """A user entry in the main thread that is not hook feedback."""
    return (entry.get('type') == 'user' and not entry.get('isMeta')
            and not entry.get('isSidechain'))


def is_main_assistant_entry(entry):
    return entry.get('type') == 'assistant' and not entry.get('isSidechain')


def content_of(entry):
    return (entry.get('message') or {}).get('content')


def parts_of(content, kind):
    return [p for p in content if isinstance(p, dict) and p.get('type') == kind]


def has_tool_result(content):
    return isinstance(content, list) and bool(parts_of(content, 'tool_result'))


def joined_text(content):
    """The text of a string or list content; '' for anything else."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return '\n'.join(p.get('text', '') for p in parts_of(content, 'text'))
    return ''


def command_text(text):
    """A slash-command turn arrives as <command-name>/x</command-name> plus
    <command-args>; return "/x args", or None for other tagged entries."""
    name = COMMAND_NAME.search(text)
    if not name:
        return None
    args = ''.join(COMMAND_ARGS.findall(text)[:1])
    return (name.group(1).strip() + ' ' + args.strip()).strip()


def owner_text(text):
    """The text when the owner typed it, a slash command as "/x args", or
    None for text that only looks typed."""
    if text.startswith('<'):
        return command_text(text)
    if not text or text.startswith(NOT_OWNER_PREFIXES):
        return None
    return text


def entry_text(entry):
    """Return the owner-typed text of a transcript user entry, or None."""
    content = content_of(entry)
    if not is_main_user_entry(entry) or has_tool_result(content):
        return None
    return owner_text(INJECTED.sub('', joined_text(content)).strip())


def starts_turn(entry):
    """True for any user entry that begins a turn: the owner's typing, but also
    task notifications and other events. Block feedback is isMeta, so a rewrite
    stays in the turn it rewrites. A compaction summary lands in the middle of
    a turn, so it starts none."""
    if not is_main_user_entry(entry) or entry.get('isCompactSummary'):
        return False
    content = content_of(entry)
    return isinstance(content, (str, list)) and not has_tool_result(content)


def assistant_text(entry):
    if not is_main_assistant_entry(entry):
        return ''
    return joined_text(content_of(entry)).strip()
