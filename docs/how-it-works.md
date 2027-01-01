# How tidemark works

The rules behind the box, the numbers they were chosen by, and what Claude Code does that you would not expect. Everything here was measured or seen on 2026-12-30 with Claude Code 2.1.358 on Windows, unless a line says otherwise.

## Which file owns what

| File | Owns |
| --- | --- |
| `hooks/asks.ts` | which prompt is an ask, and its way from Enter to the answer |
| `hooks/estimate.ts` | the time range |
| `hooks/samples.ts` | the numbers kept from finished asks |
| `hooks/text.ts`, `hooks/bar.ts` | the words and the bar |
| `hooks/register.tsx` | the events, the tool Claude reports its steps with, the drawing |
| `types/index.d.ts` | the state, and what is kept |
| `tests/` | one test per rule |

All but `register.tsx` are plain functions: they take values and return new ones, so their tests need no session.

## The way of an ask

1. You press Enter. The ask gets a number and a row, and Claude gets one line of context: this is ask 3, report steps if it needs more than two tool calls.
2. Claude sends its steps and a guess in minutes, beside its first tool calls.
3. Each time it begins the next step it sends that number, again beside another call. The bar moves then and at no other time.
4. The answer ends the ask. If background agents are still at work, the row stays open until the last one has reported.

While Claude Code waits for you, the asks of the running turn say what for. When no turn runs, it is an agent left at work that waits, so the asks with such agents say it, unless it is a dialog or a proposed goal, which belong to the session. With two such asks open, both do: Claude Code does not tell which agent it is.

An agent works for the ask that called it last. When a message wakes one that had finished, the ask that sent the message waits for it. When a command that an agent left running wakes it, the ask it had opens again.

Every 5 seconds the clock moves on. It counts working time: it stands still while a question or a permission waits for you, and a gap of more than a minute counts as sleep.

Subagents do not get the tool. Their work is part of a step of the main conversation. The lines below the step name them, with the words of Claude Code's own list of agents, read every 5 seconds: the latest progress summary, or the task it was given where there is none. An agent that goes on after it had finished counts from then, not from its first start.

Every 5 seconds the plugin also asks how many tokens the context holds. The percentage is of the size at which Claude Code compacts: it makes room at 100% at the latest, and often sooner, because the tokens are those of the last response and what came after it is not in them. `/context` counts up to the whole window, so its percentage is lower. With automatic compaction switched off the plugin counts up to the window too. The size is read again after each turn, and a new turn shows no warning until the first reading, up to 5 seconds later. It comes from Claude Code's own local count, so no request is sent.

## The time left

The range is made once for each piece of news and then held, so what is left of it counts down. News is a plan, a step or a new guess. Without any, it is made again when the time spent has doubled since the last one, after a minute at the earliest.

| Known so far | Range |
| --- | --- |
| nothing | the middle 60% of the past asks that took longer than this one so far |
| a guess from Claude | the guess, moved by how far off its earlier guesses were. Without records: half to double |
| finished steps | their pace carried on to the end, with 0.25 to 2.2 times that for the rest |
| both | the two blended. The more steps are finished, the more the pace counts |

When the range has run out, the row says "longer than expected" until one of these brings a new range. A guess of Claude that has run out does not count in it.

Past asks are 40 starting times and up to 200 of your own. The 40 run from 4 seconds to 101 minutes and stand for 4,180 asks from the sessions of one developer. They are a start, and after some weeks your own asks outweigh them five to one.

### How the rules were judged

Two sets of numbers from those sessions, without their words: 4,180 asks, and 162 step lists in which 556 steps were finished one by one.

- **Without a plan**: learned on the first 60% of the asks, judged on the 1,672 after them. The true time was inside the range in 57 to 63% of the cases, at each of nine marks from 0 seconds to 32 minutes. The range promises 60%.
- **With finished steps**: judged at each of the 556 moments, with the list in question left out. The true time was inside in 59%, and the long end was 2.2 times the short one. The middle of the range was within a factor of two of the truth in 81%.
- **Dropped**: past step lists alone held 47%, lists and pace together 35%. Both were too sure of themselves.
- **Not judged**: how Claude's guess is corrected, and how guess and pace are blended. No old session holds a guess, so these two are plain arithmetic. In a first run on a tiny site Claude guessed 1 to 4 minutes for three asks that took 13 to 56 seconds, so expect ranges that are too long on the first days. On a log scale the correction makes up half of a steady miss after three asks and about three quarters after ten, and it never moves a guess by more than a factor of four.

The ranges are wide because asks are: a short question takes seconds, a refactoring an hour.

## Asking Claude for reports

A plugin cannot see how far Claude is. It has to be told, so the wording of the tool and of the line beside each prompt decides whether the bar moves.

- With a polite wording, Opus sent no steps in a run of six tool calls. Naming the moment ("beside the first one when you can tell, beside the third at the latest") changed that: in three of three asks that needed steps it sent them in time and then reported each one. It sent none for a short question. Sonnet did as well in the one ask it was tried with. Two steps done in one command arrive as one report.
- Every answer of the tool names the next number to send, and the ask too when several are open. A model that hears it once stops after the plan.
- A report with the number of no ask moves nothing. The answer lists the open ones, so Claude can send it again.
- Haiku follows less well. In one run the plan came and no step after it.
- A report travels in the same message as another tool call, so it adds no round trip. By Claude Code's own count (`/context all`) the tool takes 600 tokens of a session and the help page 130. A prompt and a report add roughly 50 each, at three characters a token.

Claude Code has a task list of its own, but newer models do not get it by default, so a bar that only reads that list stays empty.

## What Claude Code does

Each of these shaped a rule in `asks.ts` or `register.tsx`:

- A prompt typed over a running turn reaches Claude inside that turn, wrapped in a note. One turn can hold two asks.
- The Desktop app can put a note of its own in front of the words you typed, in the same message: the list of linked sessions, for example (seen on 2026-12-31). So how a message begins is judged without such notes. A message that is only a note is not an ask, unless a picture came with it.
- A command that runs a skill begins its turn with `<command-message>`, not with the words you typed. Typed over a running turn, it is announced only when it runs, so `Next:` cannot show it before.
- Some commands need no turn at all. A row begins with its turn. In an idle session a prompt that gets none is dropped after 2 minutes, because the hooks of other plugins can hold a turn up, or once a later ask has begun, and one still shown as `Next:` after 10 seconds.
- Nothing tells a plugin that you took a waiting prompt back with the Up key. A later prompt that holds all its words, or begins with them when the last one was half typed, is the sign, or one behind it that has begun.
- A script that Claude starts inherits `CLAUDE_CODE_ENTRYPOINT`. `CLAUDECODE` tells it apart from a session with somebody at the prompt.
- The Desktop app joins a session a moment after its start. No surface yet is no proof that nobody looks.
- A shell command left running in the background is in no list a plugin can read. Its ask reads as done and opens again when the command ends. When two asks ended with that turn, it is the one with steps still to go. That is a guess, and Claude knows better: when it names another ask in a report, that one opens again. The result of the call does name the command, but by the plugin reference Claude Code marks every tool result while a plugin listens to them, and an app may then leave out the diff of an edit.
- An agent that has finished can begin again: Claude sends it a message, or a command it left running ends. It keeps its id and its start time, so only the text of the new run says which of the two it was.
- When the file with the numbers is damaged, every call to the store is refused, also the one that would replace it. The box goes on with its starting times.

## Where it was looked at

- **Terminal**: real sessions in a pseudo terminal, with short and long asks, agents, commands, prompts typed over a turn, Esc, an open question, 62 to 120 columns, two sessions at once, and a new setup that holds nothing but this plugin. On 2027-01-01 the line with the agents, before and after the answer, with the model and the time of each, the time of day at the end, and the warning about the context in a session made to compact early: `context 87% full` while Claude Code began to compact. Six agents showed as four lines and `and 2 more`, and the list got shorter as they ended. An open permission covers the box there, so the words for what it waits for were seen in unit tests only.
- **Desktop app**: in the window of a real chat, and its band on a local page in dark, light and narrow.
- **VS Code**: unit tests only.
- **macOS and Linux**: nobody has looked at the box there. CI runs the tests on both.

## Not built

- A correction per model and per number of steps.
- Longer parts in the bar for steps that took longer before.
- The box after `/resume`: it starts empty.

Left out on purpose: a percentage, a bar that hides when the plan grows, an end that moves on by itself each time it is reached, and a time taken from one earlier ask that looks alike.
