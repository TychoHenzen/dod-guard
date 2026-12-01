"""gh_body: the body text of a gh command that posts an issue or pull
request, as (target, kind, text)."""
import unittest

import support  # noqa: F401  (puts hooks/ on the import path)
from gate_gh import gh_body

BODY = 'The build is ready for review.'


class GhBodyTest(unittest.TestCase):
    def test_an_issue_body_is_read(self):
        found = gh_body('gh issue create --title T --body "%s"' % BODY)
        self.assertEqual(found, ('gh issue create', 'a GitHub issue body',
                                 BODY))

    def test_a_pr_body_given_with_b_is_read(self):
        found = gh_body("gh pr comment 5 -b 'Looks good.'")
        self.assertEqual(found[1:], ('a GitHub pull request body',
                                     'Looks good.'))

    def test_a_body_given_with_an_equals_sign_is_read(self):
        found = gh_body("gh pr edit 5 '--body=%s'" % BODY)
        self.assertEqual(found[2], BODY)

    def test_a_heredoc_body_is_unwrapped(self):
        command = ('gh pr create --title T --body "$(cat <<\'EOF\'\n'
                   'First line.\nSecond line.\nEOF\n)"')
        self.assertEqual(gh_body(command)[2], 'First line.\nSecond line.')

    def test_commands_without_a_body_are_let_through(self):
        self.assertIsNone(gh_body('gh issue create --body-file x.md'))
        self.assertIsNone(gh_body('gh pr view 5'))
        self.assertIsNone(gh_body('git commit -m "x"'))
        self.assertIsNone(gh_body('gh issue create --body "unclosed'))


if __name__ == '__main__':
    unittest.main()
