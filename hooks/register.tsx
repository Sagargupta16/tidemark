// A small box by the prompt with one row per ask. This file listens to the
// session and draws; the rules are in asks.ts, estimate.ts, bar.ts and text.ts.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Ask, Board, Sample } from '../types'
import {
  agentStarted,
  completed,
  delivered,
  EMPTY,
  inLine,
  inView,
  isAsk,
  isHeld,
  isOpen,
  isPerson,
  isRunning,
  isUnbegun,
  meant,
  planned,
  refused,
  sampleOf,
  sessionIs,
  started,
  submitted,
  ticked,
  titleOf,
  withAgents,
} from './asks'
import type { Agent, StepsCall } from './asks'
import { lengthsOf, partsOf, pictureOf, sizeIn } from './bar'
import { samplesIn, withSamples } from './samples'
import {
  agentCount,
  agentRows,
  agentsText,
  contextText,
  resultText,
  spentText,
  stepText,
  timeText,
} from './text'

const TOOL = 'mcp__tidemark__steps'
const SAMPLES = 'samples-1'
const TICK_MS = 5000
const SHOWN_ASKS = 4
/** Lines for agents, shared by the asks that have several at work. */
const SHOWN_AGENTS = 4
const LISTED_ASKS = 10
const KEPT_SKIPPED = 20
/** Columns of the box in a wide terminal. */
const WIDEST = 88
/** Below this a row says less, or its right end would push the title away. */
const NARROW = 72

/** A word without a color of its own is drawn as plain text. */
const WORD_COLORS: Record<string, string> = {
  Done: 'success',
  Stopped: 'warning',
  Error: 'error',
}

// Change the tag when the board's fields change: it declines a board that an
// earlier version left in a running session.
const board = atom({ plugin: 'tidemark', key: 'board' } as const, EMPTY, {
  shape: 'board-3',
})

const DESCRIPTION = `Shows the person how far the ask you are working on is, in a small box by the prompt. Without steps they see only a clock. Use it for every ask that needs more than two tool calls: beside the first one when you can tell, beside the third at the latest. Skip it for a short answer.
Always send it in the same message as another tool call, never alone.
- First call: steps and minutes. Name 2 to 10 steps, 2 to 5 words each, for the work before your answer; writing the answer is not a step. Minutes is your guess for the whole ask on the clock: most asks take 1 to 12, a long one 30, one with many agents or slow commands 60 or more.
- Each time you begin another step: at alone, the number of that step. All steps before it count as finished, so send it only when the one before is really done.
- When the plan changes: the whole new steps list with at.
- With several asks open: ask, the number given beside the prompt.
Nothing is needed at the end: your answer ends the ask.`

const INPUT = {
  type: 'object',
  properties: {
    ask: {
      type: 'integer',
      description: 'Number of the ask. Leave out for the newest one.',
    },
    steps: {
      type: 'array',
      items: { type: 'string', maxLength: 60 },
      minItems: 2,
      maxItems: 10,
      description: 'The whole list, each step 2 to 5 words.',
    },
    at: {
      type: 'integer',
      minimum: 1,
      description: 'Number of the step you begin now, counted from 1.',
    },
    minutes: {
      type: 'number',
      exclusiveMinimum: 0,
      description: 'Your guess for the whole ask, in minutes.',
    },
  },
  additionalProperties: false,
}

const noteFor = ({ number, state }: Ask) =>
  state === 'queued'
    ? `tidemark: this prompt is ask ${number}, sent while you work. When you take it up, pass ask: ${number} to ${TOOL}.`
    : `tidemark: this prompt is ask ${number}. If it needs more than two tool calls, send steps and minutes to ${TOOL} beside the first, beside the third at the latest.`

const answerFor = (after: Board, call: StepsCall): string => {
  const ask = meant(after, call)
  const open = after.asks.filter(one => isOpen(one) && !isUnbegun(one))

  if (ask === undefined) {
    return open.length === 0 || call.ask === undefined
      ? 'No ask is open, so nothing is shown. Carry on.'
      : `There is no ask ${call.ask}, so nothing moved. Open: ${open.map(({ number }) => number).join(', ')}.`
  }

  const { number, finished, steps } = ask
  const at = finished + 1
  // Without its number the next report could move another one.
  const name = open.length > 1 ? `ask: ${number}, ` : ''

  if (steps.length === 0) {
    return `Ask ${number} has no steps yet: send ${name}steps.`
  }

  // Said each time, since a model that hears it once stops sending steps.
  return at < steps.length
    ? `Ask ${number} is at step ${at} of ${steps.length}. When you begin step ${at + 1}, send ${name}at: ${at + 1} beside that call.`
    : `Ask ${number} is at its last step. Your answer ends it.`
}

// Kept by the module alone: a reload starts them over, the board stays.
let isUsed: boolean | null = null
let samples: Sample[] | null = null
let timer: Timer | null = null
let isTicking = false
/** Tokens at which the context is compacted, and the model's window. */
let limit: { tokens: number; window: number } | null = null
/** How the last messages began that got no row: several can wait at once. */
let skipped: string[] = []

// A script that runs Claude has nobody at the prompt, so nothing is shown. One
// started by another Claude session carries that session's entrypoint, and
// `CLAUDECODE`. An app draws a moment after the start, so no surface yet is
// no proof of a script.
const isOn = async ($: EngineInterface) => {
  if (isUsed === null) {
    const entrypoint = (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) ?? ''
    const parent = (await $.env.get('CLAUDECODE')) ?? ''
    const isDrawn = (await $.session.surfaces()).length > 0

    isUsed = isDrawn || (parent === '' && !entrypoint.startsWith('sdk-'))
  }

  return isUsed
}

const offerTool = async ($: EngineInterface) => {
  // After a reload the board is still there and its timer is not.
  keepTime($, await read($, board))
  await $.tool.register({
    name: 'steps',
    title: 'Ask steps',
    description: DESCRIPTION,
    inputSchema: INPUT,
    isDeferred: false,
    isConcurrencySafe: true,
  })
}

// The store is a file that all sessions share. When it is locked or damaged,
// the times of past asks are missing and the box goes on without them.
const pastAsks = async ($: EngineInterface): Promise<readonly Sample[]> => {
  try {
    return (samples ??= samplesIn(await $.store.get(SAMPLES)))
  } catch {
    return []
  }
}

const record = async ($: EngineInterface, asks: readonly Ask[]) => {
  // Another session can write between the read and the write: try again.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = await $.store.get(SAMPLES, { isVersioned: true })
    const next = withSamples(samplesIn(held.value), asks.map(sampleOf))
    const { isSet } = await $.store.set(SAMPLES, next, {
      ifVersion: held.version,
    })

    if (isSet) {
      samples = next
      return
    }
  }
}

const agentsOf = async ($: EngineInterface): Promise<Agent[]> => {
  const agents = await $.agent.list()

  return agents.map(({ id, parentId, startTime, label, model, status, taskStatus }) => ({
    id,
    parentId,
    startTime,
    doing: label ?? '',
    model: model ?? '',
    // One that has reported is over, also while a server it started runs on.
    isRunning:
      ['pending', 'running', 'waiting'].includes(status) &&
      taskStatus !== 'completed',
  }))
}

// Of the tokens at which the engine compacts, well before the window is full:
// at 67,000 of 100,000. With that switched off, of the window. The summary that
// names them is counted locally, and only again for another window or after a
// turn.
const contextPercent = async ($: EngineInterface): Promise<number | null> => {
  try {
    const { context } = await $.session.usage()

    if (context.tokens === undefined) {
      return null
    }

    if (limit?.window !== context.window) {
      const { breakdown } = (await $.session.usage({ breakdown: 'summary' }))
        .context
      limit = {
        tokens:
          breakdown?.autoCompactThreshold ??
          breakdown?.rawMaxTokens ??
          context.window,
        window: context.window,
      }
    }

    return Math.min(100, Math.round((context.tokens / limit.tokens) * 100))
  } catch {
    return null
  }
}

/** `14:32`, by the clock of this computer. */
const timeOfDay = (ms: number): string => {
  const date = new Date(ms)

  return [date.getHours(), date.getMinutes()]
    .map(part => String(part).padStart(2, '0'))
    .join(':')
}

const move = async (
  $: EngineInterface,
  how: (held: Board, now: number, past: readonly Sample[]) => Board,
): Promise<Board> => {
  const now = await $.clock.now()
  const past = await pastAsks($)
  let before = EMPTY
  const after = await update($, board, held => {
    before = held

    return how(held, now, past)
  })
  const done = after.asks.filter(
    ask =>
      ask.state === 'done' &&
      !before.asks.some(
        ({ number, state }) => number === ask.number && state === 'done',
      ),
  )

  keepTime($, after)

  if (done.length > 0) {
    await record($, done).catch(() => undefined)
  }

  return after
}

// One tick at a time and one timer, as in ColinVDH/claude-code-eta (MIT).
const tick = async ($: EngineInterface) => {
  if (isTicking) {
    return
  }

  isTicking = true

  try {
    const percent = await contextPercent($)
    // Read last: an agent can go on while the context is counted.
    const agents = await agentsOf($)
    await move($, (held, now, past) => ({
      ...ticked(withAgents(held, agents), now, past),
      contextPercent: percent,
    }))
  } finally {
    isTicking = false
  }
}

const keepTime = ($: EngineInterface, { asks }: Board) => {
  if (asks.some(isOpen)) {
    timer ??= $.clock.every(TICK_MS, () => void tick($))
  } else {
    timer?.cancel()
    timer = null
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    if (await isOn($)) {
      await offerTool($)
    }

    return next(e)
  })

  // An app joined, so somebody looks at what was taken for a script.
  on('session.attach', async ($, e, next) => {
    if (isUsed === false) {
      isUsed = true
      await offerTool($)
    }

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (!(await isOn($))) {
      return next(e)
    }

    const isFollowed = isAsk({
      text: e.text,
      origin: e.origin.kind,
      isMeta: e.isMeta === true,
      hasAttachment: (e.attachments?.length ?? 0) > 0,
      command: e.command?.name ?? null,
    })

    if (!isFollowed) {
      skipped = [...skipped, titleOf(e.text)].slice(-KEPT_SKIPPED)

      return next(e)
    }

    const after = await move($, (held, now, past) =>
      submitted(held, e.text, e.turnId !== undefined, now, past),
    )
    const mine = after.asks.at(-1)

    if (mine === undefined) {
      return next(e)
    }

    const entered = await next({
      ...e,
      context: [...(e.context ?? []), noteFor(mine)],
    })

    if (entered.drop !== undefined) {
      await move($, held => refused(held, mine.number))
    }

    return entered
  })

  on('turn.start', async ($, e, next) => {
    if (!(await isOn($))) {
      return next(e)
    }

    if (e.agentId === undefined) {
      const isTyped = !skipped.includes(titleOf(e.text))
      await move($, (held, now, past) =>
        started(held, e.text, e.turnId, isTyped, now, past),
      )

      return next(e)
    }

    // A run of an agent is a turn too, in a loop of its own.
    const agents = await agentsOf($)
    const agent = agents.find(({ id }) => id === e.agentId)

    if (agent !== undefined) {
      await move($, (held, now) =>
        agentStarted(held, agent, agents, e.text, now),
      )
    }

    return next(e)
  })

  // What the person typed over a running turn goes to the model in that turn.
  on('session.append', { door: 'delivery' }, async ($, e, next) => {
    const isTyped = e.agentId === undefined && isPerson(e.origin.kind)

    if (isTyped && (await isOn($))) {
      const text = e.message.content
        .map(block => (block.type === 'text' ? block.text : ''))
        .join('\n')
      await move($, (held, now) => delivered(held, text, now))
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && (await isOn($))) {
      // The person can set another compaction window between two turns.
      limit = null
      const agents = await agentsOf($)
      await move($, (held, now) =>
        completed(withAgents(held, agents), e.turnId, e.reason, now),
      )
    }

    return next(e)
  })

  on('session.state', async ($, e, next) => {
    if (await isOn($)) {
      await move($, (held, now) => sessionIs(held, e.status, e.waitingFor, now))
    }

    return next(e)
  })

  on('tool.offer', { tool: TOOL }, ($, e, next) =>
    e.agentId === undefined ? next(e) : { isOffered: false },
  )

  on('tool.call', { tool: TOOL }, async ($, e) => {
    if (e.agentId !== undefined) {
      return { result: 'Only the main conversation is tracked. Carry on.' }
    }

    const { ask, steps, at, minutes } = e
    const call: StepsCall = { ask, steps, at, minutes }
    const after = await move($, (held, now, past) =>
      planned(held, call, now, past),
    )

    return { result: answerFor(after, call) }
  }).catch(() => ({ result: 'The box was not updated. Carry on without it.' }))

  // The box shows what these calls say, so their own rows would only repeat it.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) => {
    if (e.props.tool !== TOOL || e.props.isExpanded === true) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  on('ui.render', { component: 'ToolResult' }, ($, e, next) => {
    if (e.props.tool !== TOOL || e.props.isExpanded === true) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)

    return <Box />
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const held = await read($, board)
    const { asks, waitingFor, isListOpen } = held
    const rows = inView(held).slice(-SHOWN_ASKS)
    const queued = inLine(held)
    const earlier = asks
      .filter(ask => ask.turnId !== null && !rows.includes(ask))
      .slice(-LISTED_ASKS)

    if (
      e.props.hasSurvey ||
      e.props.view.agentId !== undefined ||
      rows.length + queued.length === 0
    ) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    // The apps frame the box themselves; the terminal does not.
    const width = Math.min(e.props.bodyColumns, WIDEST)
    const frame =
      e.surface === 'terminal'
        ? ({ borderStyle: 'round', borderColor: 'promptBorder', paddingX: 1, width } as const)
        : {}

    /** Two ends of one line. The left one gives way when it is narrow. */
    const line = (left: JSX.Element, ...right: (JSX.Element | false)[]) => (
      <Box justifyContent="space-between" alignItems="center" gap="md">
        <Box flexShrink={1} minWidth={0}>
          {left}
        </Box>
        <Box flexShrink={0} alignItems="center" gap="md">
          {right}
        </Box>
      </Box>
    )

    const barOf = (ask: Ask, isStopped: boolean) => {
      const parts = partsOf(ask)

      if (e.surface !== 'terminal') {
        const { Svg } = $.ui.resolve(e)
        const size = sizeIn(width)

        return (
          <Svg
            source={pictureOf(parts, isStopped, size)}
            alt={`${ask.finished} of ${parts.length} steps finished`}
            {...size}
          />
        )
      }

      const lengths = lengthsOf(parts.length, Math.min(28, Math.floor(width / 3)))

      return (
        <Box columnGap={1}>
          {parts.map((part, index) => (
            <Text
              color={
                part === 'finished'
                  ? 'suggestion'
                  : part === 'ahead'
                    ? 'subtle'
                    : isStopped
                      ? 'warning'
                      : 'inactive'
              }
            >
              {(part === 'ahead' ? '\u2500' : '\u2501').repeat(lengths[index] ?? 1)}
            </Text>
          ))}
        </Box>
      )
    }

    const full = contextText(held.contextPercent)
    const isNarrow = width < NARROW

    const listed = Math.max(
      1,
      rows.filter(
        ask => isRunning(ask) && agentRows(ask, held.countedAt).length > 1,
      ).length,
    )
    // A terminal scrolls what is higher than this. The rest of the box: its
    // frame, a line each for the ask, its step and the number of its agents.
    const spare =
      e.surface === 'terminal'
        ? e.props.maxRows -
          rows.reduce(
            (sum, ask) =>
              sum +
              1 +
              (stepText(ask, isHeld(held, ask) ? waitingFor : null) === null ? 0 : 1) +
              (ask.agents.length === 0 ? 0 : 1),
            2 + (queued.length > 0 ? 1 : 0) + (isListOpen ? earlier.length : 0),
          )
        : Infinity
    /** How many of so many agents get a line; the rest is one line more. */
    const linesFor = (many: number) => {
      const fair = Math.floor(SHOWN_AGENTS / listed)
      const space = Math.floor(spare / listed)

      return many <= Math.min(fair, space) ? many : Math.min(fair, space - 1)
    }

    const atWork = (ask: Ask, end: JSX.Element | false) => {
      const isStopped = isHeld(held, ask)
      const step = stepText(ask, isStopped ? waitingFor : null)
      const agents = agentsText(ask, held.countedAt)
      // It is about the session, so one row says it.
      const isFull = full !== null && ask === rows[0]
      const title = (
        <Text weight="semibold" wrap="truncate-end">
          {ask.title}
        </Text>
      )
      const time = (
        <Text dimColor tabular size="footnote">
          {isFull && isNarrow ? spentText(ask.spentMs) : timeText(ask)}
        </Text>
      )
      const warning = isFull && (
        <Text color="warning" tabular size="footnote">
          {full}
        </Text>
      )

      if (step === null && agents === null) {
        return line(title, warning, time, end)
      }

      const words = (text: string | null, isWarning: boolean) => (
        <Text
          {...(isWarning ? { color: 'warning' } : { dimColor: true })}
          size="footnote"
          wrap="truncate-end"
        >
          {text}
        </Text>
      )
      const stepLine = (text: string | null, right: JSX.Element | false = false) =>
        line(
          <Box alignItems="center" gap="md">
            {ask.steps.length > 0 && (
              <Box flexShrink={0}>{barOf(ask, isStopped)}</Box>
            )}
            <Box flexShrink={1} minWidth={0}>
              {words(text, isStopped)}
            </Box>
          </Box>,
          right,
        )
      const all = agentRows(ask, held.countedAt)
      const shown = all.slice(0, Math.max(0, linesFor(all.length)))

      if (shown.length > 1) {
        return (
          <Box flexDirection="column" gap="xs">
            {line(title, warning, time)}
            {step !== null && stepLine(step)}
            {line(words(agentCount(ask), false), end)}
            {shown.map(({ doing, facts }) =>
              line(words(doing, false), words(facts, false)),
            )}
            {all.length > shown.length &&
              words(`and ${all.length - shown.length} more`, false)}
          </Box>
        )
      }

      // One line for the agents: beside a step they would be cut.
      const hasAgentLine = step !== null && agents !== null

      return (
        <Box flexDirection="column" gap="xs">
          {line(title, warning, time)}
          {stepLine(step ?? agents, !hasAgentLine && end)}
          {hasAgentLine && line(words(agents, false), end)}
        </Box>
      )
    }

    const ended = (ask: Ask, end: JSX.Element | false, isListed = false) => {
      const { word, rest } = resultText(
        ask,
        timeOfDay(ask.endedAt ?? held.countedAt),
        isNarrow,
      )

      return line(
        <Text dimColor={isListed} wrap="truncate-end">
          {isListed && `${ask.number}. `}
          {ask.title}
        </Text>,
        <Text tabular size="footnote">
          <Text color={WORD_COLORS[word] ?? 'text'}>{word}</Text>
          <Text dimColor>{rest}</Text>
        </Text>,
        end,
      )
    }

    const listLabel = isListOpen ? 'Close' : `${earlier.length} earlier`
    // With a Box inside, the desktop app adds no padding, so it lines up.
    const list = earlier.length > 0 && (
      <Button
        key="list"
        label={listLabel}
        plain
        onPress={() =>
          update($, board, held => ({ ...held, isListOpen: !held.isListOpen }))
        }
      >
        <Box>
          <Text dimColor size="footnote">
            {listLabel}
          </Text>
        </Box>
      </Button>
    )
    // Asks at work have two lines each. The terminal and VS Code would turn
    // this space into an empty line.
    const isApart =
      rows.filter(isRunning).length > 1 &&
      (e.surface === 'desktop' || e.surface === 'mobile')

    return (
      <Box flexDirection="column" gap={isApart ? 'md' : 'sm'} {...frame}>
        {isListOpen && earlier.length > 0 && (
          <Box flexDirection="column" gap="xs">
            {earlier.map(ask => ended(ask, false, true))}
          </Box>
        )}
        {rows.map((ask, index) => {
          const end = index === rows.length - 1 && list

          return isRunning(ask) ? atWork(ask, end) : ended(ask, end)
        })}
        {queued.length > 0 && (
          <Text dimColor size="footnote" wrap="truncate-end">
            Next: {queued.map(({ title }) => title).join(' | ')}
          </Text>
        )}
      </Box>
    )
  })
}
