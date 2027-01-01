---
name: help
description: >-
  Explains the tidemark box above the prompt and finds out why it is missing or
  stuck. Use when the user asks what a row, the bar or the time left means, why
  a time was wrong, why there is no box or why a step does not move, or how to
  hide the box or switch it off. Never promises an exact time or moves a step.
  Not for Claude Code's own task list, spinner or background jobs.
---

# tidemark help

The box shows one row per ask. Steps move only when Claude reports them with the `mcp__tidemark__steps` tool; the time left is a range made from past asks, Claude's guess and the pace of the finished steps.

## A question about a row

Read the section "Read a row" in `${CLAUDE_PLUGIN_ROOT}/README.md` and answer in one or two plain sentences. The range holds the middle 60% of similar asks, so about two in five end outside it. One time that was off is no fault. A row without a bar had no steps, because the ask was short or Claude sent none; that is no fault either.

## Hide it or switch it off

- In the terminal, ctrl+x ctrl+a folds what stands above the prompt, this box included, and opens it again.
- To switch it off, take the plugin's id from `claude plugin list` and give the user this line: `claude plugin disable <id>`. `enable` brings it back. An open session follows after `/reload-plugins`.

## No box, or a wrong one

Check in this order and stop at the first that fits:

1. There is none by design in `claude -p` and the SDK, in the view of a subagent, before the first ask, and for commands that look after the session, such as `/compact` or `/model`. With Remote Control it stays in the terminal on the computer.
2. The session was open before the install or the last switch and has not loaded it: `/reload-plugins`, or a new session.
3. `claude --version` is older than 2.1.337.
4. `claude plugin list` shows the plugin as disabled, or with an error. Quote the error.
5. Hooks are off: `disableAllHooks` in the settings, `--safe-mode`, or a rule of the user's organization.
6. A hook that fails is skipped alone. `claude --debug` logs it in a line that starts with `tidemark`.
7. The time left never learns from finished asks: the file with their numbers may be damaged. It is `tidemark_*.json` in `plugins/store` of the Claude Code configuration folder (`~/.claude`, or `CLAUDE_CONFIG_DIR`). Check that it is valid JSON. If it is not, the user can delete it, and the box starts over with the times it came with.
8. A step that does not move: Claude did not report it. That happens more often with small models, and nothing in the setup is broken.

If none fits, the place for a report is <https://github.com/Sagargupta16/tidemark/issues>. Leave the words of the user's asks out of it.

## Must not

- Never give one exact time left. Repeat the range, or say that it ran out.
- Never edit files of the plugin to fix a user's box: an update overwrites them.
