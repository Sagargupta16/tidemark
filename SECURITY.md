# Security policy

## What this project is

tidemark is a Claude Code plugin whose code runs inside Claude Code: it listens to a session, draws a box above the prompt and gives Claude one tool to report its steps with. It has no dependencies, starts no programs, opens no files and makes no network calls. It keeps numbers about finished asks in Claude Code's own plugin store.

`claude plugin validate .` lists every event it handles and every call it makes.

Realistic concerns:

1. **Words on disk.** The box shows the words of your asks, so they are in memory while a session runs. The store may hold numbers only.
2. **A prompt that is changed, held back or lost.** Every prompt passes through the plugin, which adds one line of context for Claude and has to leave the rest as it was.
3. **Text that breaks the drawing.** Asks and step names can hold anything. They are drawn as text and never put into the picture of the bar.
4. **Supply chain.** The workflows pin every action to a commit. The tests install the newest Claude Code from npm, in jobs that can only read this repository.

## Reporting a vulnerability

Do not open a public issue or pull request. Report it through GitHub private vulnerability reporting:

<https://github.com/Sagargupta16/tidemark/security/advisories/new>

Say what you found, how to reproduce it, the impact and a fix if you have one. Leave out real prompts and tokens. Expect a first response within 7 days, and please allow time for a fix before any public disclosure.

## In scope

- Words of an ask or a step that the plugin writes to disk or sends anywhere.
- A prompt that reaches Claude changed, late or not at all because of the plugin.
- A name or an ask that makes the plugin run or draw something else than text.
