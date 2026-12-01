"""prose_problems: what the prose reader's reply says about the text."""
import unittest

import support  # noqa: F401  (puts hooks/ on the import path)
from gate_prose_check import prose_problems

PROBLEMS = '"A run plays end to end" | a run plays nothing | You can play it'


class ProseProblemsTest(unittest.TestCase):
    def test_a_fail_returns_the_problem_lines(self):
        reply = 'PROBLEMS:\n%s\n\nVERDICT: FAIL' % PROBLEMS
        self.assertEqual(prose_problems(reply), PROBLEMS)

    def test_a_pass_or_a_fail_without_problems_returns_nothing(self):
        self.assertEqual(prose_problems('PROBLEMS:\nnone\n\nVERDICT: PASS'), '')
        self.assertEqual(prose_problems('PROBLEMS:\nnone\n\nVERDICT: FAIL'), '')

    def test_an_incomplete_reply_raises(self):
        with self.assertRaises(RuntimeError):
            prose_problems('PROBLEMS:\nnone')


if __name__ == '__main__':
    unittest.main()
