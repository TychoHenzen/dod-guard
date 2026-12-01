"""The Stop reader's reply, split into its sections, and the verdict on it.

The reader writes the message the owner wanted, and code compares its length
with the real message, because a reader asked "is this readable?" said yes to
long, report-style messages that it had just listed three or four problems
in. The length rule applies only when the reader names material the owner
does not need, so it cuts content instead of compressing sentences. When it
applied to every message, its drafts read like telegrams.
"""
import re
from dataclasses import dataclass

from gate_text import prose_words, sections, verdicts

# Measured on real final messages, three runs each: the drafts for messages
# the owner rejected cut 36-70% and 105 words or more; the drafts for messages
# the owner accepts cut under 30 words.
MIN_CUT_WORDS = 60
MIN_CUT_SHARE = 0.30
REQUIRED = ('PROBLEMS', 'WANTED', 'VERDICT')
NOTES = ('UNDERSTOOD', 'PROBLEMS')
# A problems line whose kind says the message holds material to cut, as
# 'Not needed: "quote" | why'. The reader names each problem's kind.
CUTTABLE = re.compile(r'^[^\w\n]*(not needed|padding)\b', re.M | re.I)


@dataclass
class Review:
    notes: str   # what the reader understood and the problems it found
    wanted: str  # the reader's draft of the message the owner wanted
    reason: str  # why the message fails; empty when it passes
    size: str    # the word counts of the message and the draft


def parse(reply):
    """The reply's sections, with VERDICT holding every verdict line. Raises
    when one is missing, so a garbled review is reported instead of passed."""
    parts = dict(sections(reply), VERDICT=verdicts(reply))
    missing = [name for name in REQUIRED if not parts.get(name)]
    if missing:
        raise RuntimeError('review is missing %s: %r'
                           % (', '.join(missing), reply[:200]))
    return parts


def too_long(before, after, problems):
    """True when the draft is much shorter and the reader named material to
    cut. A reader that found no problems may write "unchanged" for the draft,
    and a draft that is shorter only because its sentences are tighter is not
    a reason to send it back."""
    cut = before - after
    shorter = cut >= MIN_CUT_WORDS and cut >= MIN_CUT_SHARE * before
    return shorter and bool(CUTTABLE.search(problems))


def notes_of(parts):
    return '\n\n'.join('%s:\n%s' % (name, parts[name])
                       for name in NOTES if name in parts)


def judge(message, reply):
    """Split the reader's reply and decide."""
    parts = parse(reply or '')
    before, after = prose_words(message), prose_words(parts['WANTED'])
    failed = [name for name, hit in (
        ('cannot act on it', parts['VERDICT'][-1].upper() == 'FAIL'),
        ('too long', too_long(before, after, parts['PROBLEMS']))) if hit]
    return Review(notes=notes_of(parts), wanted=parts['WANTED'],
                  reason=' and '.join(failed),
                  size='%d -> %d words' % (before, after))
