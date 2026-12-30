# tidemark

Shows how far each ask is, right above the prompt in Claude Code: the steps finished of the steps planned, the time spent, and the time left as a range.

<picture>
  <source media="(prefers-color-scheme: dark) and (min-width: 1012px)" srcset="docs/box-dark.svg">
  <source media="(prefers-color-scheme: light) and (min-width: 1012px)" srcset="docs/box-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/box-dark-phone.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/box-light-phone.svg">
  <img src="docs/box-dark-phone.svg" width="880" alt="The box above the message field while Claude adds a dark mode. It starts with the ask and '5 s, up to 15 min left'. A bar with five parts fills up step by step beside 'Step 3 of 5: Store the choice'. A second ask typed meanwhile shows as 'Next: Write the release note'. At the end both read 'Done', the first one 'in 7 min, guessed 4 to 16 min'.">
</picture>

A tidemark is the line that shows how far the water has come. The asks in the picture are made up. The words and numbers are what the plugin prints for them.

## Install

In your shell:

```bash
claude plugin install tidemark --marketplace Sagargupta16/tidemark
```

New sessions in the terminal and in the Code tab of the Desktop app have the box from their first ask. In an open one, run `/reload-plugins` first. It needs Claude Code 2.1.337 or later and nothing else.

A newer version comes with `claude plugin update tidemark@tidemark`. It comes by itself once you turn on auto-update for this marketplace: `/plugin`, then **Marketplaces**.

## Read a row

In the terminal the box is drawn with characters. This one is from a real session on a small demo site:

```text
╭─────────────────────────────────────────────────────────────────────────────╮
│ Add a dark mode with a switch in the header. Keep …  22 s, up to 5 min left │
│ ━━━━━━ ━━━━━━ ───── ──────  Step 2 of 4: Add dark mode and switch           │
│ Next: Write the release note for it in NOTES.md                             │
╰─────────────────────────────────────────────────────────────────────────────╯
```

| In the row | Meaning |
| --- | --- |
| `4 min` | Working time. It stands still while Claude waits for you and while the computer sleeps. |
| `about 6 to 12 min left` | The range, made to hold about three in five asks. |
| `up to 14 min left` | The same range when its short end is too short to tell you anything. |
| `longer than expected (6 to 12 min)` | The range ran out. A new one comes with the next step, or once the time spent has doubled since the last one. |
| the bar, `Step 2 of 5: Run the tests` | One part per step, moved only when Claude reports it. A short ask has no bar. |
| `Waiting for you` | A question or a permission is open. The row turns amber. |
| `Next: ...` | What you typed meanwhile. Claude mostly takes it up inside the running answer, so two asks can be at work at once. |
| `2 agents still at work` | The answer is there, its background agents are not finished. |
| `Done in 9 min, guessed 6 to 12 min` | The end beside the first range, so you can judge the guess. |
| `Answered at step 2 of 3` | Claude answered before it reported the last step. |
| `3 earlier` | Opens the last asks of the session. |

Ask Claude "what does this row mean?" or run `/tidemark:help` when one puzzles you.

## Where the time left comes from

- **Before there is a plan**: from past asks that took longer than this one so far.
- **With a plan**: from Claude's own guess, corrected by how far off its earlier guesses were.
- **With finished steps**: more and more from their pace.

It starts with 40 times that stand for 4,180 asks from my own sessions, so the first days fit my work better than yours. Each ask you finish is added, up to 200. [How it works](docs/how-it-works.md) has the formulas, how they were judged and what could not be.

## What it costs and keeps

- About 730 tokens per session by Claude Code's own count (`/context all`), and roughly 50 more for each ask and each step report. A report travels beside another tool call, so it adds no round trip.
- Numbers about finished asks stay on your computer, in Claude Code's plugin store: start, working time, number of steps, Claude's guess, time at each step. The plugin never stores the words of an ask or a step. Claude Code's own transcript holds them, like the rest of the conversation.
- No dependencies, no network calls, no account.

## Where you see it

| Place | |
| --- | --- |
| Terminal | yes |
| Desktop app, Code tab | yes, in local sessions. WSL sessions there load no plugins. For an SSH session, install it on the remote machine. |
| VS Code extension | should work. Tested with unit tests only, so tell me what you see. |
| Phone and claude.ai | no. With Remote Control the box stays in the terminal on your computer. |
| `claude -p` and the SDK | off, because nobody looks |

## What it cannot do

- Know how far Claude is. It shows what Claude reports, and small models report less: Haiku sometimes sends a plan and no step after it.
- Tell you one exact time or a percentage. Nobody knows it, and a wrong exact number helps less than a range.
- See shell commands that Claude or an agent leaves running. The row says done, and comes back when they bring news.

## Hide it or switch it off

In the terminal, ctrl+x ctrl+a folds what stands above the prompt, this box included, and opens it again. To switch it off everywhere:

```bash
claude plugin disable tidemark@tidemark
```

## Where ideas came from

Seven other projects got here first, and reading them made this one better. Nothing of theirs is copied except the few lines named in the code.

- [Gimzki/claude-code-progress-bar](https://github.com/Gimzki/claude-code-progress-bar) (MIT): the plugin brings its own tool, and its description holds the instructions.
- [ewxgwy1987/claude-code-progress-board](https://github.com/ewxgwy1987/claude-code-progress-board) (MIT): time spent waiting for you does not count.
- [meyer-coder/claude-code-eta](https://github.com/meyer-coder/claude-code-eta) (MIT): earlier guesses correct the next one, and an ask stays open while its agents work.
- [nicolopignatelli/claude-code-eta](https://github.com/nicolopignatelli/claude-code-eta) (MIT): the tool's own rows stay out of the chat.
- [SynchronicEros/claude-code-progress-zh](https://github.com/SynchronicEros/claude-code-progress-zh) (MIT): a prompt is pending until its turn begins.
- [ColinVDH/claude-code-eta](https://github.com/ColinVDH/claude-code-eta) (MIT): one clock tick at a time.
- [TomerBenShimol/claude-time-estimate](https://github.com/TomerBenShimol/claude-time-estimate) (no license, so ideas only): past asks longer than the time already spent, and an end that is held until there is news.

tidemark is an independent project, not made or endorsed by Anthropic. Found something? [CONTRIBUTING.md](CONTRIBUTING.md) says what helps, [SECURITY.md](SECURITY.md) how to report a hole in private.

## License

[MIT](LICENSE)
