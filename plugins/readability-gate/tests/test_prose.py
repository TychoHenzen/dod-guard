"""prose_of: which tool calls carry prose, and what the prose reader is
given for each."""
import os
import tempfile
import unittest

import support  # noqa: F401  (puts hooks/ on the import path)
from gate_edits import applied
from gate_prose import prose_of

SENTENCE = 'You can play a 7-day run end-to-end with no crashes or softlocks. '
PROSE = SENTENCE * 4


def edited(text, tool, params):
    """The Prose for an edit of a Markdown file that holds text."""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 'doc.md')
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
        return prose_of(tool, dict(params, file_path=path))


class ProseOfTest(unittest.TestCase):
    def test_writing_a_markdown_file_sends_its_content(self):
        prose = prose_of('Write', {'file_path': 'docs/PLAN.md',
                                   'content': PROSE})
        self.assertEqual(prose.target, 'docs/PLAN.md')
        self.assertIn('PLAN.md', prose.kind)
        self.assertEqual(prose.text, PROSE)

    def test_other_files_and_short_text_are_not_read(self):
        self.assertIsNone(prose_of('Write', {'file_path': 'a.py',
                                             'content': PROSE}))
        self.assertIsNone(prose_of('Write', {'file_path': 'a.md',
                                             'content': 'One short note.'}))

    def test_code_blocks_are_folded_away(self):
        content = PROSE + '\n```\nsome code\n```\n'
        prose = prose_of('Write', {'file_path': 'a.md', 'content': content})
        self.assertIn('[code block]', prose.text)
        self.assertNotIn('some code', prose.text)

    def test_an_edit_sends_the_changed_paragraph_and_the_one_before(self):
        text = 'Far away.\n\nThe build is ready.\n\nOld text.\n\nAfter it.'
        prose = edited(text, 'Edit', {'old_string': 'Old text.',
                                      'new_string': PROSE})
        self.assertEqual(prose.text, 'The build is ready.\n\n' + PROSE)

    def test_a_multi_edit_sends_each_changed_part(self):
        edits = [{'old_string': 'One.', 'new_string': PROSE},
                 {'old_string': 'Two.', 'new_string': 'And then two.'}]
        prose = edited('One.\n\nTwo.', 'MultiEdit', {'edits': edits})
        self.assertIn('[...]', prose.text)
        self.assertIn('And then two.', prose.text)

    def test_an_edit_replaces_one_match_unless_replace_all_is_set(self):
        one = {'old_string': 'x', 'new_string': 'y'}
        self.assertEqual(applied('x x', [one]), ('y x', ['y']))
        every = dict(one, replace_all=True)
        self.assertEqual(applied('x x', [every]), ('y y', ['y']))

    def test_a_subagent_prompt_is_read(self):
        prose = prose_of('Agent', {'description': 'Fix the map',
                                   'prompt': PROSE})
        self.assertEqual(prose.target, 'agent: Fix the map')

    def test_a_gh_body_in_a_shell_command_is_read(self):
        command = 'gh issue create --title T --body "%s"' % PROSE
        prose = prose_of('Bash', {'command': command})
        self.assertEqual(prose.kind, 'a GitHub issue body')

    def test_other_tools_carry_no_prose(self):
        self.assertIsNone(prose_of('Read', {'file_path': 'a.md'}))
        self.assertIsNone(prose_of('Bash', {'command': 'git status'}))


if __name__ == '__main__':
    unittest.main()
