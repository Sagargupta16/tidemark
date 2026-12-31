# Changelog

## [0.1.1] - 2026-12-31

- Fixed: an ask had no row when the Desktop app put a note of its own in front of your words, such as the list of linked sessions. The plugin took the whole message for one that a program wrote. In two weeks of one developer's sessions that was 17 of 332 prompts.

## [0.1.0] - 2026-12-31

First version.

- A box above the prompt in the terminal, the Desktop app and VS Code: one row per ask with a bar of one part per step, the step at work, the time spent and the time left as a range.
- The time left comes from past asks before there is a plan, from Claude's guess once there is one, and more and more from the pace of the finished steps. It starts with 40 times taken from 4,180 asks and adds your own.
- Asks typed meanwhile show as `Next: ...`, background agents as `2 agents still at work`, and an open question or permission stops the clock.
- `/tidemark:help` explains a row and finds out why the box is missing.
- Only numbers are kept, never the words of an ask or a step.
