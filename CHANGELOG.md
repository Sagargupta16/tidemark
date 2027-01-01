# Changelog

## [0.3.0] - 2027-01-01

- Added: each agent at work is shown with its model and how long it has been at it, such as `haiku, 2 min`.
- Changed: several agents have a line each, four at most and then `and 3 more`, where one line held them all and cut the third. Two asks with agents share the four lines. The one line stays for a single agent, for three or more asks with agents, and in a terminal too low for the list.
- Added: an ask that has ended says at what time of day: `Done at 14:32 in 9 min, guessed 6 to 12 min`, `Answered at 14:32, step 2 of 3, after 4 min`. A narrow window, in the terminal one under 77 columns, leaves out the guess and the step, so the ask itself stays readable.
- Added: a row warns when the context is nearly full, from 80%: `context 84% full`. Claude Code compacts it at 100% at the latest, which is before the window that `/context` counts up to is full. In a narrow window the warning takes the place of the time left.
- An open session that loads this version starts with an empty box, and its asks count from 1 again.

## [0.2.0] - 2027-01-01

- Added: a row says what it waits for, such as `Waiting for your permission` or `Waiting for your answer`, in place of `Waiting for you`. In the terminal the open permission or question covers the box, so there you will rarely see it. An ask that has answered says so too when it is the agents it left at work that need you.
- Added: the agents at work have a line with what each one does, also while Claude itself still works: `2 agents at work: Read the routes, Check the tests`. A narrow window cuts the end of that line, never the step.
- Changed: after the answer the row says `Answered, agents still at work` instead of `2 agents still at work`, and the line below counts and names them.
- An open session that loads this version starts with an empty box, and its asks count from 1 again.

## [0.1.2] - 2027-01-01

- Fixed: a step that Claude reported for an ask that had already answered moved the bar of another one. It happens when Claude goes on with an earlier ask, for example after a command in the background has ended. Now the ask it names opens again and the others stay as they are. In three days of one developer's sessions that was 16 of 335 reports with a number.
- Fixed: with several asks open, the tool told Claude to send the next step without the number of its ask, so the step could land on the newer one. A step without a number now goes to the ask that has a plan.
- Fixed: a short ask typed meanwhile vanished when a later one held its letters inside a longer word, such as "test" in "latest".
- Fixed: an ask got a new number, and a skill no row, when its turn began more than 10 seconds after Enter.
- Fixed: a message of a program could get a row when another one waited behind it.
- Fixed: a picture sent alone got no row when the Desktop app put a note of its own in front.
- Fixed: an ask still at work was dropped once 50 newer ones had come.
- README and help page: an open session loads a new install by itself.

## [0.1.1] - 2026-12-31

- Fixed: an ask had no row when the Desktop app put a note of its own in front of your words, such as the list of linked sessions. The plugin took the whole message for one that a program wrote. In two weeks of one developer's sessions that was 17 of 332 prompts.

## [0.1.0] - 2026-12-31

First version.

- A box above the prompt in the terminal, the Desktop app and VS Code: one row per ask with a bar of one part per step, the step at work, the time spent and the time left as a range.
- The time left comes from past asks before there is a plan, from Claude's guess once there is one, and more and more from the pace of the finished steps. It starts with 40 times taken from 4,180 asks and adds your own.
- Asks typed meanwhile show as `Next: ...`, background agents as `2 agents still at work`, and an open question or permission stops the clock.
- `/tidemark:help` explains a row and finds out why the box is missing.
- Only numbers are kept, never the words of an ask or a step.
