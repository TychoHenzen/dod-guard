"""The text an Edit or MultiEdit call leaves in a file, and the paragraphs it
changed. The prose reader gets each changed paragraph with the one before it,
because a vague "it" or "that" can only be judged against the text it points
back to."""
PARAGRAPH_BREAK = '\n\n'
EXCERPT_BREAK = '\n\n[...]\n\n'


def read_file(path):
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read()
    except OSError:
        return ''


def apply_edit(text, edit):
    """The text after one edit, which replaces the first match unless
    replace_all is set."""
    old, new = edit.get('old_string', ''), edit.get('new_string', '')
    if not old:
        return text
    if edit.get('replace_all'):
        return text.replace(old, new)
    return text.replace(old, new, 1)


def applied(text, edits):
    """The text after the edits, and the new strings that hold text."""
    for edit in edits:
        text = apply_edit(text, edit)
    news = [edit.get('new_string', '') for edit in edits]
    return text, [new for new in news if new.strip()]


def paragraph_start(text, index):
    """Where the paragraph holding index starts."""
    found = text.rfind(PARAGRAPH_BREAK, 0, index)
    if found < 0:
        return 0
    return found + len(PARAGRAPH_BREAK)


def paragraph_end(text, index):
    """Where the paragraph holding index ends."""
    found = text.find(PARAGRAPH_BREAK, index)
    if found < 0:
        return len(text)
    return found


def around(text, new):
    """The paragraphs that hold new, with the paragraph before them."""
    at = text.find(new)
    if at < 0:
        return new
    start = paragraph_start(text, at)
    if start > 0:
        start = paragraph_start(text, start - len(PARAGRAPH_BREAK))
    return text[start:paragraph_end(text, at + len(new))]


def edited_excerpts(path, edits):
    """The changed paragraphs of the file at path, as they will read after
    the edits, each with the paragraph before it."""
    text, landed = applied(read_file(path), edits)
    return EXCERPT_BREAK.join(around(text, new) for new in landed)
