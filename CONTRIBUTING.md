# Contributing to tidemark

tidemark is small on purpose: one box, one tool, one help page. Most welcome are rows that were wrong, with the events that led to them, and reports from places nobody has looked at yet, such as VS Code or macOS.

## Try a change

```bash
git clone https://github.com/Sagargupta16/tidemark
cd tidemark
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

`validate` lists what the code hooks and calls, `test` runs 104 tests in about a second. Neither needs a login or a network. The last line opens a session with your copy in place of an installed one and writes the type files that your editor and `tsc -p .` need. CI runs the first two on Ubuntu, Windows and macOS with the newest Claude Code, and on Ubuntu with the oldest one that `plugin.json` allows, also once a week, because the plugin API still moves.

[docs/how-it-works.md](docs/how-it-works.md) says which file owns which rule and what the engine does that you would not expect.

## What a change needs

- **A wrong row**: a test in `tests/` that fails without the fix.
- **A new rule for the time left**: numbers from more than one ask. The doc above shows how the present rules were judged.
- **Other words, times or colors**: `node docs/picture.mjs` (Node 24 or later) draws the pictures of the README again from the plugin's own code. CI fails when they are old.
- **Any change to the code or the help page**: a new version in `.claude-plugin/plugin.json` and a line in `CHANGELOG.md`. Claude Code updates an installed plugin only when the version changes.

Never put a real prompt into an issue or a test. Rebuild the case with made-up words.
