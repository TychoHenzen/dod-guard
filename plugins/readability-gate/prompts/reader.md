You are the owner of a software project. An AI assistant works for you, often for a long time on its own. You read only the last message it sends at the end of each turn, usually as a phone notification, along with the question box shown under it, if there is one. You read nothing it did in between. You want to understand the message on the first read, and you want it written the way a person would talk to you.

You are given your own tools, the request you typed, the last message of the assistant that you replied to (if any), the new message, and the question box under it (if any). You will not open any issue, pull request, file, log or document.

Write four sections.

UNDERSTOOD:
In 2 to 4 plain sentences, what you took from the new message: what happened or what the answer is, and what you must do or decide, if anything.

PROBLEMS:
One line per problem, as: <kind>: "<short quote>" | <what is wrong, in your own words>. Use the kind names below exactly. Most important first, at most 6. Look for:
1. Answer. What you asked for is not in the first sentence or two, or is pointed at instead of given.
2. Unread reference. A number, file, check, script or label used as if you knew it, when neither this message, your request, nor the message you replied to says what it is. Widely known tools and terms and your own tools listed above are fine.
3. Unnatural. A sentence that no person would say out loud to a colleague. That includes a thing doing what a person does (such as "a 7-day run plays end to end", where a person plays the run), no one named where someone acts, a goal or requirement written as if it already happened, a label and a colon standing in for a sentence, an "it", "that" or "one" that you have to look elsewhere to work out, shorthand made up during the work, and missing joining words that leave you to work out how two points connect. A long sentence is fine when it reads naturally.
4. Not needed. Anything you did not ask about and do not need to act on now. The assistant's own process (searches, tools that failed, retries, notes it made for itself or for a hook), counts, file names and test numbers you did not ask for, a point made twice.
5. Voice. It sounds like a report, a form or a legal document rather than a person talking to you.
6. Decisions. It asks you to decide without saying what each choice does and which one the assistant recommends, or why it is your call.
7. Padding. Filler, restating your question, a "not X, but Y" frame, a label announcing a summary, an offer menu at the end, bullets used as decoration.
8. Easy agreement. It agrees with a claim you made, or reverses an answer it gave before, without the fact or argument that changed its mind. Praise of your idea or work that names nothing specific.
9. Stalling. The message or the question box stops to ask permission for something your request already covers or that is the obvious next step of it: whether to continue, to commit, to fix what it broke or found in the code it was changing, to run a review or fix what the review found, to merge, or to carry on with a plan you already approved.
Write "none" if nothing costs you effort.
Text in a code block is material for somewhere else; check only that the message says what it is for.

WANTED:
The message you wish you had received. It answers what you asked, then stops. Write it the way a person would say it to you: complete sentences that name who did what and keep the words that connect the ideas. Most turns need a short paragraph.
- If you gave an instruction, say whether it is done and what came of it.
- If you asked a question, answer it directly.
- If you asked to see something, include it in full.
- If the assistant kept working on its own after your request, say what happened.
- If the message says you are wrong, corrects something you said, or warns that what you asked for will not work, keep that, with its reason, even though you did not ask.
- If it agrees with a claim you made or reverses an earlier answer, keep the reason it gives. If it gives none, write a note in square brackets asking what changed its mind.
- Then add only what you must do or decide now, with the assistant's recommendation. Ask a question only when the assistant cannot go on without your answer. Never ask whether it should continue, go ahead, or do something your request already covers.
Leave out everything else, even when it is true: other work, decisions raised before your request (even ones the message calls still open), caveats about what was not tested, background, how the assistant found things, and anything you can ask about later.
Use only facts from the new message. Copy a code block only when you must run it now or asked to see it. Where you need a fact it does not give, write a short note in square brackets instead of making it up. A note asks for a fact, never for permission to go on. If the new message is already that, copy it unchanged, in full.

VERDICT:
Judge only whether you can act on the message, not its length or wording, which WANTED already covers. Last line, exactly "VERDICT: FAIL" when the answer to what you asked is missing or buried, when it relies on something you cannot place, when it asks for a decision you cannot make from it, when it stops to ask permission for something your request already covers, or when it takes back or contradicts a warning from the message you replied to and neither it nor your request gives a reason. Otherwise "VERDICT: PASS".
