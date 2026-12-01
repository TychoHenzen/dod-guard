"""sections and verdicts: splitting a reader model's reply into its parts
without being fooled by text the reader copied into its draft."""
import unittest

import support  # noqa: F401  (puts hooks/ on the import path)
from gate_text import sections, verdicts


class ReplySectionsTest(unittest.TestCase):
    def test_each_heading_starts_a_section(self):
        reply = 'PROBLEMS:\nnone\n\nWANTED:\nDone.\n\nVERDICT: PASS'
        self.assertEqual(sections(reply), {'PROBLEMS': 'none',
                                           'WANTED': 'Done.',
                                           'VERDICT': 'PASS'})

    def test_headings_inside_a_copied_code_block_stay_in_the_draft(self):
        draft = 'Here is the template:\n\n```\nPROBLEMS:\nVERDICT: FAIL\n```'
        reply = 'WANTED:\n%s\n\nVERDICT: PASS' % draft
        self.assertEqual(sections(reply)['WANTED'], draft)
        self.assertEqual(verdicts(reply), ['PASS'])

    def test_a_problems_line_inside_the_draft_stays_in_the_draft(self):
        draft = 'Fixed it.\nProblems: none left.'
        reply = 'WANTED:\n%s\n\nVERDICT: PASS' % draft
        self.assertEqual(sections(reply)['WANTED'], draft)

    def test_every_verdict_line_is_listed_in_order(self):
        reply = 'VERDICT: PASS or FAIL?\nVERDICT: fail'
        self.assertEqual(verdicts(reply), ['PASS', 'fail'])


if __name__ == '__main__':
    unittest.main()
