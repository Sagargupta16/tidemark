# tidemark

Shows how far each ask is, right above the prompt in Claude Code: the steps finished of the steps planned, the time spent, and the time left as a range.

<p>
<picture>
  <source media="(max-width: 1011px) and (prefers-color-scheme: dark)" srcset="docs/box-dark-phone.svg">
  <source media="(max-width: 1011px)" srcset="docs/box-light-phone.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/box-dark.svg">
  <img src="docs/box-light.svg" width="880" alt="The box above the message field while Claude adds a dark mode. It starts with the ask and '5 s, up to 15 min left'. A bar with five parts fills up step by step beside 'Step 3 of 5: Store the choice'. A second ask typed meanwhile shows as 'Next: Write the release note'. At the end both read 'Done', the first one 'at 14:32 in 7 min, guessed 4 to 16 min'.">
</picture>
</p>

```bash
claude plugin install tidemark --marketplace Sagargupta16/tidemark
```

There is nothing to set up. New sessions in the terminal and in the Code tab of the Desktop app have the box from their first ask.

**[How it works](#how-it-works) | [Read a row](#read-a-row) | [Install, update, remove](#install) | [Hide it or switch it off](#hide-it-or-switch-it-off) | [Where you see it](#where-you-see-it) | [What it costs and keeps](#what-it-costs-and-keeps)**

A tidemark is the line that shows how far the water has come. The asks in the pictures are made up. The words and numbers are what the plugin prints for them.

## How it works

<p>
<picture>
  <source media="(max-width: 1011px) and (prefers-color-scheme: dark)" srcset="docs/how-it-works-dark-phone.svg">
  <source media="(max-width: 1011px)" srcset="docs/how-it-works-light-phone.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/how-it-works-dark.svg">
  <img src="docs/how-it-works-light.svg" width="880" alt="Five moments of one ask, each with its range on a line from 0 to 20 minutes and the words in the box. You ask: Add a search page. The range is the middle 60% of the past asks that took longer, and the box says '5 s, up to 14 min left'. Claude plans 4 steps and guesses 10 min. The range is its guess, corrected by its earlier misses: '20 s, about 4 to 11 min left'. Claude begins step 3. Guess 50%, pace of the finished steps 50%: '2 min, up to 8 min left'. Claude begins step 4. Guess 25%, pace 75%: '4 min, up to 5 min left'. Claude answers: 'Done at 14:31 in 6 min, guessed 5 to 11 min'. A line for the real end rises from there through all the ranges to the past asks, and 6 min and the guess of 10 are kept for the next ask.">
</picture>
</p>

1. **You press Enter.** The box shows the time spent and a first range, taken from past asks that took longer than this one so far.
2. **Claude sends its steps and its own guess.** The guess is corrected by how far off its earlier ones were. Without earlier ones it stands for half to double the time.
3. **Each step that Claude begins moves the bar.** It also makes a new range, in which the pace of the finished steps counts more each time. In between, the range is held, so the time left counts down, until the time spent has doubled since the last one (after a minute at the earliest).
4. **The answer ends the ask.** Its time and Claude's guess are kept for the next one, as numbers without words.

It starts with 40 times that stand for 4,180 asks from my own sessions, so the first days fit my work better than yours. Each ask you finish is added, up to 200. [docs/how-it-works.md](docs/how-it-works.md) has the formulas, how they were judged and what could not be.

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
| `Waiting for your permission at step 2 of 5: ...` | Claude cannot go on without you. The row turns amber and says what is open: a permission, a question (`your answer`) or a dialog. In the terminal you see that permission or question itself: it takes the place of the box until you answer. `Waiting for you` alone means that Claude Code gave no reason this version knows. |
| `Next: ...` | What you typed meanwhile. Claude mostly takes it up inside the running answer, so two asks can be at work at once. |
| `7 agents at work`, then a line for each: `Read the routes`, `haiku, 2 min` | The agents that work for this ask and what each one does: its latest progress where Claude Code writes one, else the task it was given. At the right its model and for how long it has been at it. Four get a line, then `and 3 more`. Two asks with agents share the four. A single agent gets one line for all of it, and so does each ask when three or more have agents or the terminal is too low for the list. |
| `context 84% full` | The context of the session is nearly full. Claude Code compacts it at 100% at the latest and often sooner, because the number is from its last response. It is higher than the one in `/context`, which counts up to the whole window. Shown from 80%, while an ask is at work. |
| `Answered, agents still at work` | The answer is there. The ask ends when its background agents do. |
| `Done at 14:32 in 9 min, guessed 6 to 12 min` | The time of day, the working time, and beside it the first range that was made from Claude's steps, so you can judge the guess. A narrow window, in the terminal one under 77 columns, leaves out the guess, and in the rows below the step. |
| `Answered at 14:32, step 2 of 3, after 4 min` | Claude answered before it reported the last step. The row opens again when it goes on. |
| `Stopped at 14:32, step 2 of 5, after 3 min` | You stopped it. `Error` in its place means that the turn failed. |
| `3 earlier` | Opens the last asks of the session, up to ten. |

Ask Claude "what does this row mean?" or run `/tidemark:help` when one puzzles you.

## Install

It needs Claude Code 2.1.337 or later and nothing else.

<details open>
<summary><b>In your shell, one line</b></summary>

```bash
claude plugin install tidemark --marketplace Sagargupta16/tidemark
```

A session that is already open loads it by itself. If the box does not come with your next ask, run `/reload-plugins`: Claude Code before 2.1.339 may need it.

</details>

<details>
<summary><b>Inside a session</b></summary>

```text
/plugin marketplace add Sagargupta16/tidemark
/plugin install tidemark@tidemark
```

Claude Code 2.1.337 and 2.1.338 need `/reload-plugins` after it.

</details>

<details>
<summary><b>Update</b></summary>

```bash
claude plugin update tidemark@tidemark
```

An open session follows after `/reload-plugins`. New versions come by themselves once you turn on auto-update for this marketplace: `/plugin`, then **Marketplaces**.

</details>

<details>
<summary><b>Remove</b></summary>

```bash
claude plugin uninstall tidemark@tidemark
claude plugin marketplace remove tidemark
```

The file with the numbers of your finished asks stays: `tidemark_*.json` in `~/.claude/plugins/store`. Delete it if nothing should be left. By [the docs](https://code.claude.com/docs/en/plugins/mods/interface#keep-state) Claude Code removes it itself after 30 days without use, or the number of days in your `cleanupPeriodDays` setting.

</details>

## Hide it or switch it off

In the terminal, ctrl+x ctrl+a folds what stands above the prompt, this box included, and opens it again. Folded, it stays so until you open it or start Claude Code again.

To switch it off everywhere:

```bash
claude plugin disable tidemark@tidemark
```

`claude plugin enable tidemark@tidemark` brings it back. An open session follows after `/reload-plugins`.

## Where you see it

| Place | |
| --- | --- |
| Terminal | yes |
| Desktop app, Code tab | yes, in local sessions. WSL sessions there load no plugins. For an SSH session, install it on the remote machine. |
| VS Code extension | should work. Tested with unit tests only, so tell me what you see. |
| Phone and claude.ai | no. With Remote Control the box stays in the terminal on your computer. |
| Cloud sessions | not tested. By [the docs](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run) not every one draws what a plugin adds. |
| `claude -p` and the SDK | off, because nobody looks |
| Other coding agents | no. It is made of Claude Code's own plugin API. |

## What it costs and keeps

- About 730 tokens per session by Claude Code's own count (`/context all`), and roughly 50 more for each ask and each step report. A report travels beside another tool call, so it adds no round trip.
- Numbers about finished asks stay on your computer, in Claude Code's plugin store: start, working time, number of steps, Claude's guess, time at each step. The plugin never stores the words of an ask, a step or an agent. Claude Code's own transcript holds them, like the rest of the conversation.
- No dependencies, no network calls, no account.

## What it cannot do

- Know how far Claude is. It shows what Claude reports, and small models report less: Haiku sometimes sends a plan and no step after it.
- Tell you one exact time or a percentage. Nobody knows it, and a wrong exact number helps less than a range.
- See shell commands that Claude or an agent leaves running. The row says done, and comes back when they bring news.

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
