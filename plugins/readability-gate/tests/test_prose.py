"""The prose check: which tool calls carry prose, what the reader is given,
and the once-per-text denial. The reader is replaced by a stub, so no model
is called."""
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

HOOKS = os.path.join(os.path.dirname(__file__), '..', 'hooks')
sys.path.insert(0, HOOKS)
import gate_state  # noqa: E402
from gate_prose import gh_body, prose_of  # noqa: E402
from gate_verdict import prose_problems  # noqa: E402

spec = importlib.util.spec_from_file_location(
    'readability_gate_prose', os.path.join(HOOKS, 'readability-gate.py'))
entry = importlib.util.module_from_spec(spec)
spec.loader.exec_module(entry)

SENTENCE = 'You can play a 7-day run end-to-end with no crashes or softlocks. '
PROSE = SENTENCE * 4
PROBLEMS = '"A run plays end to end" | a run plays nothing | You can play it'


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
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'doc.md')
            with open(path, 'w', encoding='utf-8') as f:
                f.write('Far away.\n\nThe build is ready.\n\nOld text.\n\n'
                        'After it.')
            prose = prose_of('Edit', {'file_path': path,
                                      'old_string': 'Old text.',
                                      'new_string': PROSE})
        self.assertEqual(prose.text, 'The build is ready.\n\n' + PROSE)

    def test_a_multi_edit_sends_each_changed_part(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'doc.md')
            with open(path, 'w', encoding='utf-8') as f:
                f.write('One.\n\nTwo.')
            edits = [{'old_string': 'One.', 'new_string': PROSE},
                     {'old_string': 'Two.', 'new_string': 'And then two.'}]
            prose = prose_of('MultiEdit', {'file_path': path, 'edits': edits})
        self.assertIn('[...]', prose.text)
        self.assertIn('And then two.', prose.text)

    def test_a_subagent_prompt_is_read(self):
        prose = prose_of('Agent', {'description': 'Fix the map',
                                   'prompt': PROSE})
        self.assertEqual(prose.target, 'agent: Fix the map')

    def test_other_tools_carry_no_prose(self):
        self.assertIsNone(prose_of('Read', {'file_path': 'a.md'}))


class GhBodyTest(unittest.TestCase):
    def test_an_issue_body_is_read(self):
        prose = gh_body('gh issue create --title T --body "%s"' % PROSE)
        self.assertEqual((prose.target, prose.text), ('gh issue create', PROSE))

    def test_a_pr_body_given_with_b_is_read(self):
        prose = gh_body("gh pr comment 5 -b 'Looks good.'")
        self.assertEqual(prose.kind, 'a GitHub pull request body')
        self.assertEqual(prose.text, 'Looks good.')

    def test_a_heredoc_body_is_unwrapped(self):
        command = ('gh pr create --title T --body "$(cat <<\'EOF\'\n'
                   'First line.\nSecond line.\nEOF\n)"')
        self.assertEqual(gh_body(command).text, 'First line.\nSecond line.')

    def test_commands_without_a_body_are_let_through(self):
        self.assertIsNone(gh_body('gh issue create --body-file x.md'))
        self.assertIsNone(gh_body('gh pr view 5'))
        self.assertIsNone(gh_body('git commit -m "x"'))
        self.assertIsNone(gh_body('gh issue create --body "unclosed'))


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


class CheckProseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for name, value in (('STATE_DIR', tmp.name),
                            ('LOG_PATH', os.path.join(tmp.name, 'g.log'))):
            patcher = mock.patch.object(gate_state, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = mock.patch.object(entry, 'review_prose',
                                    mock.Mock(return_value=PROBLEMS))
        self.review = patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, target='a.md', agent=''):
        data = {'hook_event_name': 'PreToolUse', 'session_id': 's1',
                'tool_name': 'Write', 'transcript_path': 'none.jsonl',
                'tool_input': {'file_path': target, 'content': PROSE}}
        if agent:
            data['agent_id'] = agent
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            entry.handle_pre_tool_use(data)
        return out.getvalue().strip()

    def test_a_failing_text_is_denied_with_the_problems(self):
        out = json.loads(self.call())['hookSpecificOutput']
        self.assertEqual(out['permissionDecision'], 'deny')
        self.assertIn(PROBLEMS, out['permissionDecisionReason'])
        self.assertIn('a.md', out['permissionDecisionReason'])

    def test_the_same_text_goes_through_on_the_next_try(self):
        self.call()
        self.assertEqual(self.call(), '')
        self.review.assert_called_once()

    def test_another_file_or_another_agent_is_checked_again(self):
        self.call()
        self.assertIn('deny', self.call(target='b.md'))
        self.assertIn('deny', self.call(agent='agent7'))

    def test_a_passing_text_goes_through(self):
        self.review.return_value = ''
        self.assertEqual(self.call(), '')


if __name__ == '__main__':
    unittest.main()
