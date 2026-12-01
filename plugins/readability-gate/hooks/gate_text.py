"""Text helpers that both checks share: code blocks, word counts, and the
sections of a reader model's reply."""
import re

# A Markdown fence of backticks or tildes, closed by the same fence.
CODE_BLOCK = re.compile(r'^[ \t]*(`{3,}|~{3,}).*?^[ \t]*\1', re.M | re.S)
NOT_NEWLINE = re.compile(r'[^\n]')
WORD = re.compile(r"[A-Za-z0-9']+")
# Case-sensitive, so a "Problems:" line inside the draft is not a heading.
# The lead-in, such as "**", stays on the heading's own line, so a match never
# starts on a blank line above it.
SECTION = re.compile(
    r'^[^\w\n]*(UNDERSTOOD|PROBLEMS|WANTED|VERDICT):', re.M)
VERDICT = re.compile(r'^[^\w\n]*VERDICT:\W*(PASS|FAIL)\b', re.M | re.I)


def prose_words(text):
    # ASSUMPTION: a code block is material the owner asked for, such as a
    # commit message or a command, and not prose. A draft may copy it or drop
    # it, so only the prose around it is counted.
    return len(WORD.findall(CODE_BLOCK.sub('', text)))


def blanked(text):
    """The text with every code block blanked out at the same length, so a
    heading or verdict line that the draft copies inside one is not read as
    the reader's own."""
    return CODE_BLOCK.sub(lambda m: NOT_NEWLINE.sub(' ', m.group()), text)


def sections(reply):
    """{name: text} for each section heading; the first one that has text
    wins."""
    found = {}
    marks = list(SECTION.finditer(blanked(reply)))
    ends = [mark.start() for mark in marks[1:]] + [len(reply)]
    for mark, end in zip(marks, ends):
        text = reply[mark.end():end].strip()
        if text:
            found.setdefault(mark.group(1), text)
    return found


def verdicts(reply):
    """Every verdict outside a code block, PASS or FAIL, in order. The reader
    sometimes writes a second verdict line, and the last one counts."""
    return VERDICT.findall(blanked(reply))
