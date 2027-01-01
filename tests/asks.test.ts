import { describe, expect, test } from 'claude-code/testing'

import {
  agentStarted,
  completed,
  delivered,
  EMPTY,
  inLine,
  inView,
  isAsk,
  isHeld,
  planned,
  refused,
  sampleOf,
  sessionIs,
  started,
  submitted,
  ticked,
  titleOf,
  withAgents,
} from '../hooks/asks'
import type { Agent } from '../hooks/asks'
import { resultText } from '../hooks/text'
import type { Ask, Board } from '../types'

const SEC = 1000
const MIN = 60 * SEC
const T0 = 1_000_000 * SEC

const sent = (text: string, more: object = {}) =>
  isAsk({
    text,
    origin: 'composer',
    isMeta: false,
    hasAttachment: false,
    command: null,
    ...more,
  })

/** The board after an ask was typed into an idle session and its turn began. */
const working = (text = 'fix the bug', board: Board = EMPTY, now = T0) =>
  started(
    submitted(board, text, false, now, []),
    text,
    `turn-${board.nextNumber}`,
    true,
    now,
    [],
  )

/** Time as the bar's own timer counts it: every 5 seconds. */
const after = (board: Board, ms: number) => {
  let next = board

  for (let done = 0; done < ms; done += 5 * SEC) {
    next = ticked(next, next.countedAt + 5 * SEC, [])
  }

  return next
}

const ask = (board: Board, number = 1): Ask => {
  const found = board.asks.find(one => one.number === number)

  if (found === undefined) {
    throw new Error(`no ask ${number}`)
  }

  return found
}

const agent = (id: string, startTime: number): Agent => ({
  id,
  startTime,
  isRunning: true,
  doing: `work of ${id}`,
  model: 'claude-haiku-5-5',
})

/** How a turn begins that a command started, as a live session showed it. */
const echo = (name: string, args = '') =>
  `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>${args}</command-args>`

/** What the Desktop app can put in front of the words a person typed. */
const NOTE = '<system-reminder>\nTwo linked sessions are running.\n</system-reminder>'

const states = (board: Board) =>
  board.asks.map(({ number, state }) => `${number} ${state}`)

describe('what counts as an ask', () => {
  test('a typed prompt does, on every way a person can send one', () => {
    for (const origin of ['composer', 'bridge', 'sdk', 'channel']) {
      expect(sent('do it!', { origin })).toBe(true)
    }
  })

  test('a message no person sent does not', () => {
    expect(sent('build is red', { origin: 'peer' })).toBe(false)
    expect(sent('build is red', { origin: 'task-notification' })).toBe(false)
    expect(sent('build is red', { isMeta: true })).toBe(false)
    expect(sent('<task-notification>x</task-notification>')).toBe(false)
    expect(sent('  <scheduled-task name="a">x</scheduled-task>')).toBe(false)
  })

  test('a skill does, a housekeeping command does not', () => {
    expect(sent('/verify', { command: 'verify' })).toBe(true)
    expect(sent('/compact', { command: 'compact' })).toBe(false)
  })

  test('a paste and a picture alone do', () => {
    expect(sent('<pasted_content id="1">log</pasted_content>')).toBe(true)
    expect(sent('', { hasAttachment: true })).toBe(true)
    expect(sent('')).toBe(false)
  })

  test('words behind a note of the app do, the note alone does not', () => {
    expect(sent(`${NOTE}\nsort the list`)).toBe(true)
    expect(sent(`${NOTE}\n${NOTE}\nsort the list`)).toBe(true)
    expect(sent(NOTE)).toBe(false)
    expect(sent(`${NOTE}\n<task-notification>x</task-notification>`)).toBe(false)
  })

  test('a picture alone behind a note of the app does', () => {
    expect(sent(NOTE, { hasAttachment: true })).toBe(true)

    const board = started(submitted(EMPTY, NOTE, false, T0, []), NOTE, 't', true, T0, [])

    expect(states(board)).toEqual(['1 working'])
    expect(ask(board).title).toBe('An attachment')
  })
})

describe('the title', () => {
  test('is the words of the person without the paste', () => {
    const text = 'why this?\n<pasted_content id="7">a log</pasted_content id="7">'

    expect(titleOf(text)).toBe('why this?')
  })

  test('is the pasted text when there is nothing else', () => {
    expect(titleOf('<pasted_content id="7">a  log</pasted_content>')).toBe(
      'a log',
    )
  })

  test('leaves out a note of the app in front of a paste', () => {
    expect(
      titleOf(`${NOTE}\n<pasted_content id="7">a log</pasted_content>`),
    ).toBe('a log')
  })
})

test('a title and a step hold no control characters: the engine draws none', () => {
  const raw = 'fix \u0007this \u001b[31mred\u001b[0m\u0085 line'
  const board = planned(working(raw), { steps: ['read\u0000it', 'b'] }, T0, [])

  expect(ask(board).title).toBe('fix this [31mred [0m line')
  expect(ask(board).steps).toEqual(['read it', 'b'])
})

describe('one ask', () => {
  test('counts only the time it is worked on', () => {
    const board = after(working(), 30 * SEC)

    expect(ask(board).spentMs).toBe(30 * SEC)
  })

  test('stops its clock while it waits for the person', () => {
    const asked = sessionIs(after(working(), 30 * SEC), 'waiting', 'input needed', T0 + 30 * SEC)
    const answered = sessionIs(after(asked, 5 * MIN), 'busy', undefined, T0 + 330 * SEC)

    expect(ask(after(answered, 10 * SEC)).spentMs).toBe(40 * SEC)
  })

  test('leaves out the time the PC slept', () => {
    const board = after(working(), 30 * SEC)
    const awake = ticked(board, board.countedAt + 8 * 60 * MIN, [])

    expect(ask(awake).spentMs).toBe(30 * SEC)
  })

  test('is done with the answer, stopped by Esc, failed by an error', () => {
    const ended = (reason: string) =>
      completed(working(), 'turn-1', reason, T0 + SEC)
    const end = (reason: string) => states(ended(reason))

    for (const reason of ['answer', 'aborted', 'error']) {
      expect(ended(reason).asks[0]?.endedAt).toBe(T0 + SEC)
    }

    expect(end('answer')).toEqual(['1 done'])
    expect(end('aborted')).toEqual(['1 stopped'])
    expect(end('error')).toEqual(['1 failed'])
    expect(end('refusal')).toEqual(['1 failed'])
  })

  test('is not ended by the end of another turn', () => {
    expect(states(completed(working(), 'other', 'answer', T0))).toEqual([
      '1 working',
    ])
  })

  test('is taken out when the prompt was refused', () => {
    expect(refused(working(), 1).asks).toEqual([])
  })

  test('still gets a row when its prompt event was missed', () => {
    expect(states(started(EMPTY, 'fix it', 't', true, T0, []))).toEqual([
      '1 working',
    ])
  })

  test('gets no row for a message no person sent', () => {
    expect(started(EMPTY, 'fix it', 't', false, T0, []).asks).toEqual([])
    expect(
      started(EMPTY, '<cross-session-message>x', 't', true, T0, []).asks,
    ).toEqual([])
  })

  test('keeps its row when its turn starts with other words', () => {
    const typed = submitted(EMPTY, '/verify all', false, T0, [])

    for (const words of ['Run the checks.', echo('verify', 'all')]) {
      const board = started(typed, words, 't', true, T0, [])

      expect(states(board)).toEqual(['1 working'])
      expect(ask(board).title).toBe('/verify all')
      expect(ask(board).turnId).toBe('t')
    }
  })
})

describe('steps', () => {
  const plan = { steps: ['read', 'write', 'test', 'report'], minutes: 8 }
  const withPlan = planned(working(), plan, T0, [])

  test('a list and a guess give a range before any step is finished', () => {
    expect(ask(withPlan).steps.length).toBe(4)
    expect(ask(withPlan).finished).toBe(0)
    expect(Math.round((ask(withPlan).expected?.high ?? 0) / MIN)).toBe(16)
  })

  test('the step that begins finishes the ones before it', () => {
    const board = planned(after(withPlan, MIN), { at: 3 }, T0 + MIN, [])

    expect(ask(board).finished).toBe(2)
    expect(ask(board).ticks).toEqual([MIN, MIN])
  })

  test('a step number past the list finishes all and no more', () => {
    expect(ask(planned(withPlan, { at: 99 }, T0, [])).finished).toBe(4)
  })

  test('a new list replaces the old one and keeps what is finished', () => {
    const moved = planned(withPlan, { at: 2 }, T0, [])
    const board = planned(moved, { steps: ['a', 'b', 'c', 'd', 'e'] }, T0, [])

    expect(ask(board).steps.length).toBe(5)
    expect(ask(board).finished).toBe(1)
  })

  test('bad input changes nothing', () => {
    const board = planned(
      withPlan,
      { ask: 'x', steps: 'no', at: 'two', minutes: -4 },
      T0,
      [],
    )

    expect(ask(board).steps).toEqual(ask(withPlan).steps)
    expect(ask(board).finished).toBe(0)
    expect(ask(board).guessMs).toBe(8 * MIN)
  })

  test('the first guess is the one it is judged by', () => {
    const board = planned(withPlan, { minutes: 30 }, T0, [])

    expect(ask(board).guessMs).toBe(30 * MIN)
    expect(sampleOf(ask(board)).guessMs).toBe(8 * MIN)
  })

  test('open the ask again that they name, and leave the others alone', () => {
    const first = completed(planned(working('first'), plan, T0, []), 'turn-1', 'answer', T0)
    const second = planned(working('second', first), { steps: ['a', 'b', 'c'] }, T0, [])
    const board = planned(second, { ask: 1, at: 3 }, T0, [])

    expect(states(board)).toEqual(['1 working', '2 working'])
    expect(ask(board, 1).finished).toBe(2)
    expect(ask(board, 2).finished).toBe(0)
    expect(states(completed(board, 'turn-2', 'answer', T0))).toEqual(['1 done', '2 done'])
  })

  test('with the number of no ask go nowhere', () => {
    expect(planned(withPlan, { ask: 7, steps: ['a', 'b'], at: 2 }, T0, [])).toEqual(withPlan)
  })

  test('without a number move the ask that has a plan', () => {
    const typed = submitted(withPlan, 'second', true, T0, [])
    const board = planned(delivered(typed, 'second', T0), { at: 2 }, T0, [])

    expect(ask(board, 1).finished).toBe(1)
    expect(ask(board, 2).steps).toEqual([])

    // A guess alone is for the newest one, as the tool says.
    const guessed = planned(board, { minutes: 5 }, T0, [])

    expect(ask(guessed, 1).guessMs).toBe(8 * MIN)
    expect(ask(guessed, 2).guessMs).toBe(5 * MIN)
  })

  test('with no ask open they go nowhere', () => {
    const board = completed(working(), 'turn-1', 'answer', T0)

    expect(planned(board, plan, T0, [])).toEqual(board)
  })
})

describe('asks typed while another one runs', () => {
  /** What the engine hands to the model, as a live session showed it. */
  const wrapped = (typed: string) =>
    `<system-reminder>\nThe user sent a new message while you were working:\n${typed}\n\nThis is how Claude Code surfaces messages the user sends.\n</system-reminder>`
  const two = submitted(working('first'), 'second one', true, T0 + SEC, [])

  test('wait in line and spend no time', () => {
    const board = after(two, 20 * SEC)

    expect(states(board)).toEqual(['1 working', '2 queued'])
    expect(ask(board, 2).spentMs).toBe(0)
  })

  test('are worked on once they reach the model in the same turn', () => {
    const board = delivered(two, wrapped('second  one'), T0 + 2 * SEC)

    expect(states(board)).toEqual(['1 working', '2 working'])
    expect(states(completed(board, 'turn-1', 'answer', T0 + 3 * SEC))).toEqual([
      '1 done',
      '2 done',
    ])
  })

  test('are told apart when only one of them has reached it', () => {
    const three = submitted(two, 'third one', true, T0 + SEC, [])
    const board = delivered(three, wrapped('third one'), T0 + 2 * SEC)

    expect(states(board)).toEqual(['1 working', '2 queued', '3 working'])
  })

  test('are found with a paste in the middle, or as a picture alone', () => {
    const paste = 'see <pasted_content id="1">a log</pasted_content id="1"> why?'

    const alone = '<pasted_content id="1">a log</pasted_content id="1">'

    for (const typed of [paste, alone, '']) {
      const waiting = submitted(working(), typed, true, T0, [])

      expect(states(delivered(waiting, wrapped(typed), T0))).toEqual([
        '1 working',
        '2 working',
      ])
    }
  })

  test('stay in line when something else reaches the model', () => {
    const board = delivered(two, wrapped('Agent a1 is idle'), T0 + 2 * SEC)

    expect(states(board)).toEqual(['1 working', '2 queued'])
  })

  test('start with their own turn when the first one has answered', () => {
    const answered = completed(two, 'turn-1', 'answer', T0 + 2 * SEC)
    const board = started(answered, 'second one', 't2', true, T0 + 3 * SEC, [])

    expect(states(board)).toEqual(['1 done', '2 working'])
  })

  test('begin together when one turn holds them all', () => {
    const three = submitted(two, 'third one', true, T0 + SEC, [])
    const answered = completed(three, 'turn-1', 'answer', T0 + 2 * SEC)
    const text = 'second one\nthird one'
    const board = started(answered, text, 't2', true, T0 + 3 * SEC, [])

    expect(states(board)).toEqual(['1 done', '2 working', '3 working'])

    // The later one can be part of the earlier one and still be an ask.
    const part = submitted(two, 'second', true, T0 + SEC, [])

    expect(
      states(delivered(part, wrapped('second one\nsecond'), T0 + 2 * SEC)),
    ).toEqual(['1 working', '2 working', '3 working'])
  })

  test('are taken up by a steps call that names them', () => {
    const board = planned(two, { ask: 2, steps: ['a', 'b'] }, T0 + 2 * SEC, [])

    expect(states(board)).toEqual(['1 working', '2 working'])
    expect(ask(board, 2).steps).toEqual(['a', 'b'])
    expect(ask(board, 1).steps).toEqual([])
  })

  test('do not stay open for ever when nothing announced them', () => {
    const answered = completed(two, 'turn-1', 'answer', T0 + 2 * SEC)
    const idle = sessionIs(answered, 'idle', undefined, T0 + 2 * SEC)

    expect(states(after(idle, 5 * SEC))).toEqual(['1 done', '2 queued'])
    expect(states(after(idle, 20 * SEC))).toEqual(['1 done'])
  })

  test('are one ask when taken back, made longer and sent again', () => {
    const longer = 'second one, on the phone too'
    const again = submitted(two, longer, true, T0 + 2 * SEC, [])
    const board = delivered(again, wrapped(longer), T0 + 3 * SEC)

    expect(states(board)).toEqual(['1 working', '2 queued', '3 working'])
    expect(inLine(again).map(({ number }) => number)).toEqual([3])
    expect(inLine(board)).toEqual([])
  })

  test('are one ask when taken back and sent again as they were', () => {
    const again = submitted(two, 'second one', true, T0 + 2 * SEC, [])
    const board = delivered(again, wrapped('second one'), T0 + 3 * SEC)

    expect(states(board)).toEqual(['1 working', '2 queued', '3 working'])
    expect(inLine(board)).toEqual([])
  })

  test('are not taken for a part of a longer word', () => {
    const typed = submitted(working('first'), 'test', true, T0, [])
    const both = submitted(typed, 'use the latest version', true, T0, [])
    const board = delivered(both, wrapped('use the latest version'), T0)

    expect(inLine(both).map(({ number }) => number)).toEqual([2, 3])
    expect(states(board)).toEqual(['1 working', '2 queued', '3 working'])
  })

  test('are both worked on when one begins like the other', () => {
    const typed = submitted(working('first'), 'do it', true, T0, [])
    const both = submitted(typed, 'do items 4 and 5', true, T0, [])
    const board = delivered(both, wrapped('do it\ndo items 4 and 5'), T0)

    expect(states(board)).toEqual(['1 working', '2 working', '3 working'])
  })

  test('are one ask when the last word was only half typed', () => {
    const typed = submitted(working('first'), 'fix the bu', true, T0, [])
    const again = submitted(typed, 'fix the bug', true, T0, [])

    expect(inLine(again).map(({ number }) => number)).toEqual([3])
  })

  test('are one ask when made longer in a script without spaces', () => {
    const typed = submitted(working('first'), '\u4fee\u590d', true, T0, [])
    const again = submitted(typed, '\u4fee\u590d\u9519\u8bef', true, T0, [])

    expect(inLine(again).map(({ number }) => number)).toEqual([3])
  })

  test('are found when the title is cut in the middle of a word', () => {
    const long = `${'a'.repeat(155)} longword`
    const board = delivered(submitted(working(), long, true, T0, []), wrapped(long), T0)

    expect(states(board)).toEqual(['1 working', '2 working'])
  })

  test('stay in line while a command runs that was typed before them', () => {
    const typed = submitted(working('first'), 'in blue', true, T0, [])
    const answered = completed(typed, 'turn-1', 'answer', T0 + SEC)
    // The engine names a command only when it is about to run.
    const command = submitted(answered, '/say:hi all', false, T0 + SEC, [])
    const text = echo('say:hi', 'all')
    const board = started(command, text, 't2', true, T0 + 2 * SEC, [])

    expect(states(board)).toEqual(['1 done', '2 queued', '3 working'])
    expect(inLine(board).map(({ number }) => number)).toEqual([2])
  })
})

describe('the asks with a row', () => {
  const rows = (board: Board) => inView(board).map(({ number }) => number)
  const end = (board: Board, turnId: string) =>
    completed(board, turnId, 'answer', board.countedAt)

  test('are the ones at work, else those of the last turn', () => {
    const first = working('first')
    const second = working('second', end(first, 'turn-1'), T0 + MIN)

    expect(rows(EMPTY)).toEqual([])
    expect(rows(submitted(EMPTY, '/odd', false, T0, []))).toEqual([])
    expect(rows(first)).toEqual([1])
    expect(rows(end(first, 'turn-1'))).toEqual([1])
    expect(rows(second)).toEqual([2])
  })

  test('are the ask that came back last, not the newest one', () => {
    const asleep = end(
      withAgents(working('first'), [agent('a1', T0)]),
      'turn-1',
    )
    const second = end(working('second', asleep, T0 + MIN), 'turn-2')
    const report = '<task-notification>done</task-notification>'
    const back = started(second, report, 't3', false, T0 + 2 * MIN, [])

    expect(rows(second)).toEqual([1])
    expect(rows(end(withAgents(back, []), 't3'))).toEqual([1])
  })
})

describe('background agents', () => {
  const a6 = agent('a6', T0 + 10 * SEC)
  const a7 = agent('a7', T0 + 11 * SEC)
  const over = (one: Agent): Agent => ({ ...one, isRunning: false })
  const reportOf = (id: string) =>
    `<agent-message from="${id}">\n[Subagent hand-back] The text below is the final report`
  const answered = (...running: Agent[]) =>
    completed(
      withAgents(after(working(), 20 * SEC), running),
      'turn-1',
      'answer',
      T0 + 20 * SEC,
    )

  test('keep the ask open after the answer, with its clock on', () => {
    const board = answered(a6)

    expect(states(board)).toEqual(['1 background'])
    expect(ask(after(board, 10 * SEC)).spentMs).toBe(30 * SEC)
  })

  test('are kept with what each one does, on one line and not too long', () => {
    const a8 = { ...agent('a8', T0 + 12 * SEC), doing: `reading\n${'x'.repeat(200)}` }
    const { agents } = ask(answered(a6, over(a7), a8))

    expect(agents).toHaveLength(2)
    expect(agents[0]!.doing).toBe('work of a6')
    expect(agents[1]!.doing).toMatch(/^reading x+$/)
    expect(agents[1]!.doing.length).toBeLessThan(100)
  })

  test('are timed from when they began, and again when they go on', () => {
    const since = (board: Board) => ask(board).agents.map(one => one.since)
    const first = answered(a6)
    const later = withAgents(after(first, 10 * SEC), [a6])
    const ended = ticked(withAgents(later, [over(a6)]), T0 + 30 * SEC, [])
    const again = agentStarted(ended, a6, [a6], 'go on', T0 + 5 * MIN)

    expect(since(first)).toEqual([a6.startTime])
    expect(since(later)).toEqual([a6.startTime])
    expect(ask(ended).endedAt).toBe(T0 + 30 * SEC)
    expect(since(again)).toEqual([T0 + 5 * MIN])
    expect(ask(again).endedAt).toBe(null)

    // It goes on before a tick has seen that it was over.
    const soon = agentStarted(later, a6, [a6], 'go on', T0 + 5 * MIN)
    expect(since(soon)).toEqual([T0 + 5 * MIN])

    // No tick ran while nothing was open, so what it read last is too old.
    const full = { ...ended, contextPercent: 84 }
    const reopened = agentStarted(full, a6, [a6], 'go on', T0 + 5 * MIN)
    expect(reopened.contextPercent).toBe(null)
    const isOpen = agentStarted({ ...later, contextPercent: 84 }, a6, [a6], 'go on', T0)
    expect(isOpen.contextPercent).toBe(84)
  })

  test('hold the ask up for the person only when no other one is at work', () => {
    const held = sessionIs(answered(a6), 'waiting', 'permission prompt', T0 + 20 * SEC)
    const second = working('another one', answered(a6), T0 + 20 * SEC)
    const both = sessionIs(second, 'waiting', 'permission prompt', T0 + 20 * SEC)

    expect(isHeld(answered(a6), ask(answered(a6)))).toBe(false)
    expect(isHeld(held, ask(held))).toBe(true)
    expect(isHeld(both, ask(both, 1))).toBe(false)
    expect(isHeld(both, ask(both, 2))).toBe(true)
  })

  test('hold the ask up also behind a command that needed no turn', () => {
    const typed = submitted(answered(a6), '/odd', false, T0 + 20 * SEC, [])
    const held = sessionIs(typed, 'waiting', 'permission prompt', T0 + 21 * SEC)

    expect(isHeld(held, ask(held, 1))).toBe(true)
  })

  test('do not hold it up when the person has a dialog of the session open', () => {
    for (const waitingFor of ['dialog open', 'goal proposal']) {
      const answeredOne = sessionIs(answered(a6), 'waiting', waitingFor, T0 + 20 * SEC)
      const atWork = sessionIs(working(), 'waiting', waitingFor, T0)

      expect(isHeld(answeredOne, ask(answeredOne))).toBe(false)
      expect(isHeld(atWork, ask(atWork))).toBe(true)
    }
  })

  test('close the ask when the last one has ended', () => {
    const board = withAgents(answered(a6), [over(a6)])

    expect(states(ticked(board, T0 + 25 * SEC, []))).toEqual(['1 done'])
  })

  test('keep it open when another one has reported before them', () => {
    const back = started(
      withAgents(answered(a6, a7), [over(a6), a7]),
      reportOf('a6'),
      't2',
      false,
      T0 + MIN,
      [],
    )
    const board = completed(
      withAgents(back, [over(a6), a7]),
      't2',
      'answer',
      T0 + 2 * MIN,
    )

    expect(states(board)).toEqual(['1 background'])
    expect(ask(board).agents).toHaveLength(1)
  })

  test('bring back the ask they were started for, not the newest', () => {
    const b1 = agent('b1', T0 + MIN + SEC)
    const both = completed(
      withAgents(working('second', answered(a6), T0 + MIN), [a6, b1]),
      'turn-2',
      'answer',
      T0 + 2 * MIN,
    )
    const back = (id: string) =>
      started(both, reportOf(id), 't3', false, T0 + 3 * MIN, [])

    expect(states(both)).toEqual(['1 background', '2 background'])
    expect(states(back('a6'))).toEqual(['1 working', '2 background'])
    expect(states(back('b1'))).toEqual(['1 background', '2 working'])

    // Steps sent without a number are about the ask of the running turn.
    const plan = planned(back('a6'), { steps: ['a', 'b'] }, T0 + 3 * MIN, [])

    expect(ask(plan, 1).steps).toEqual(['a', 'b'])
    expect(ask(plan, 2).steps).toEqual([])
  })

  test('belong to the ask that was worked on when they started', () => {
    const second = working('second', answered(a6), T0 + MIN)
    const board = withAgents(second, [a6])

    expect(ask(board, 1).agents).toHaveLength(1)
    expect(ask(board, 2).agents).toHaveLength(0)
  })

  test('bring their ask back when their report starts a turn', () => {
    const second = completed(
      working('second', answered(a6), T0 + MIN),
      'turn-2',
      'answer',
      T0 + 2 * MIN,
    )
    const from = '<agent-message from="a6">\n'
    const start = (text: string) =>
      states(started(second, text, 't3', true, T0 + 3 * MIN, []))

    // Both forms were seen in one live session.
    for (const report of [
      '<task-notification>\n<task-id>a6</task-id>\n</task-notification>',
      `${from}[Subagent hand-back] The text below is the final report`,
    ]) {
      expect(start(report)).toEqual(['1 working', '2 done'])
    }

    expect(start(`${from}which port do you use?`)).toEqual([
      '1 background',
      '2 done',
    ])
  })

  // How a run of an agent begins that was over, as live sessions showed it.
  const message = 'The coordinator sent a message while you were working:\ngo on'
  const news = '[SYSTEM NOTIFICATION]\n\n<task-notification>\n<task-id>b1</task-id>'
  const ended = ticked(withAgents(answered(a6), [over(a6)]), T0 + 25 * SEC, [])

  test('work for the ask that called them last', () => {
    const second = working('second', ended, T0 + MIN)
    const board = agentStarted(second, a6, [a6], message, T0 + MIN)

    expect(states(board)).toEqual(['1 done', '2 working'])

    const waits = completed(
      withAgents(board, [a6]),
      'turn-2',
      'answer',
      T0 + 2 * MIN,
    )
    expect(states(waits)).toEqual(['1 done', '2 background'])
    expect(
      states(started(waits, reportOf('a6'), 't3', false, T0 + 3 * MIN, [])),
    ).toEqual(['1 done', '2 working'])
  })

  test('open their own ask again when their background work wakes them', () => {
    const second = working('second', ended, T0 + MIN)

    expect(states(ended)).toEqual(['1 done'])
    expect(states(agentStarted(ended, a6, [a6], news, T0 + MIN))).toEqual([
      '1 background',
    ])
    expect(states(agentStarted(second, a6, [a6], news, T0 + MIN))).toEqual([
      '1 background',
      '2 working',
    ])
  })

  test('open the last ask again when they start after its answer', () => {
    const late = agent('c1', T0 + MIN)

    expect(states(agentStarted(ended, late, [late], 'go', T0 + MIN))).toEqual([
      '1 background',
    ])
  })

  test('that another agent started belong to the ask of that one', () => {
    const second = working('second', answered(a6), T0 + MIN)
    const inner = { ...agent('d1', T0 + 2 * MIN), parentId: 'a6' }
    const board = agentStarted(second, inner, [a6, inner], 'go', T0 + 2 * MIN)

    expect(ask(board, 1).agents).toHaveLength(2)
    expect(ask(board, 2).agents).toHaveLength(0)
  })
})

describe('the words of a finished ask', () => {
  const resultAt = (at: number, reason: string) => {
    const steps = ['Read', 'Write', 'Check', 'Answer']
    const plan = planned(working(), { steps, minutes: 4 }, T0, [])
    const board = planned(plan, { at }, T0, [])
    const { word, rest } = resultText(
      ask(completed(board, 'turn-1', reason, T0 + 40 * SEC)),
      '14:32',
    )

    return word + rest
  }

  test('compare the time with the first guess', () => {
    expect(resultAt(4, 'answer')).toBe('Done at 14:32 in 40 s, guessed 2 to 8 min')
  })

  test('do not call a plan done that was left early', () => {
    expect(resultAt(2, 'answer')).toBe('Answered at 14:32, step 2 of 4, after 40 s')
  })

  test('name the step where it ended early', () => {
    expect(resultAt(2, 'aborted')).toBe('Stopped at 14:32, step 2 of 4, after 40 s')
    expect(resultAt(2, 'error')).toBe('Error at 14:32, step 2 of 4, after 40 s')
  })
})

test('a turn that carries on reopens the ask worked on last', () => {
  const done = completed(working(), 'turn-1', 'answer', T0 + SEC)
  const board = started(done, '', 't2', false, T0 + 2 * SEC, [])

  expect(states(board)).toEqual(['1 working'])
  expect(ask(board).turnId).toBe('t2')
})

test('a report with a note of the app in front carries on as well', () => {
  const answered = completed(working(), 'turn-1', 'answer', T0 + SEC)
  const text = `${NOTE}\n<task-notification>x</task-notification>`
  const board = started(answered, text, 't2', false, T0 + 2 * SEC, [])

  expect(states(board)).toEqual(['1 working'])
})

test('of two asks in one turn, news goes on with the plan that is not through', () => {
  const steps = ['Wait', 'Say done']
  const plan = planned(working('long'), { steps, minutes: 1 }, T0, [])
  const typed = submitted(plan, 'short', true, T0 + SEC, [])
  const both = delivered(typed, 'short', T0 + 2 * SEC)
  const done = completed(both, 'turn-1', 'answer', T0 + 3 * SEC)
  const news = '<task-notification>\n<task-id>b1</task-id>\n</task-notification>'
  const board = started(done, news, 't2', false, T0 + 4 * SEC, [])

  expect(states(done)).toEqual(['1 done', '2 done'])
  expect(states(board)).toEqual(['1 working', '2 done'])
})

test('a command that needed no turn leaves no row', () => {
  const done = completed(working(), 'turn-1', 'answer', T0 + SEC)
  const typed = (board: Board) => submitted(board, '/odd', false, T0 + SEC, [])

  // The engine may tell that the session is idle, or say nothing at all.
  expect(inView(after(typed(EMPTY), 20 * SEC))).toEqual([])
  expect(after(typed(EMPTY), 3 * MIN).asks).toEqual([])
  expect(states(after(typed(done), 3 * MIN))).toEqual(['1 done'])
  expect(
    after(sessionIs(typed(EMPTY), 'idle', undefined, T0 + SEC), 3 * MIN).asks,
  ).toEqual([])
})

test('a command that needed no turn takes no row from another ask', () => {
  const agents = [agent('a1', T0)]
  const answered = completed(withAgents(working(), agents), 'turn-1', 'answer', T0)
  const typed = submitted(answered, '/odd', false, T0, [])
  const at = T0 + 30 * SEC

  // A turn that carries on, and one that a program began.
  expect(states(started(typed, '', 't2', true, at, []))).toEqual(['1 working', '2 working'])
  expect(ask(started(typed, '', 't2', true, at, []), 2).turnId).toBe(null)
  expect(ask(started(typed, 'report', 't2', false, at, []), 2).turnId).toBe(null)

  // Nor the steps of that turn, nor the turn of a command sent after it.
  const report = started(typed, 'report', 't2', false, at, [])
  const other = submitted(typed, '/dispatch', false, at, [])

  expect(ask(planned(report, { steps: ['a', 'b'] }, at, []), 2).steps).toEqual([])
  expect(states(started(other, echo('foreman:dispatch'), 't2', true, at, []))).toEqual([
    '1 background',
    '3 working',
  ])

  // It is given up once a later ask has begun.
  const later = submitted(typed, 'next', false, at, [])
  expect(states(started(later, 'next', 't2', true, at, []))).toEqual(['1 background', '3 working'])
})

test('an ask keeps its number when its turn is slow to begin', () => {
  for (const [typed, words] of [['fix it', 'fix it'], ['/verify', echo('verify')]] as const) {
    const waiting = after(submitted(EMPTY, typed, false, T0, []), 40 * SEC)
    const board = started(waiting, words, 't', true, waiting.countedAt, [])

    expect(states(board)).toEqual(['1 working'])
  }
})

test('an ask at work is kept when many others came after it', () => {
  let board = working('long')

  for (let index = 0; index < 60; index += 1) {
    board = submitted(board, `later ${index}`, false, T0, [])
    board = completed(started(board, `later ${index}`, `t${index}`, true, T0, []), `t${index}`, 'answer', T0)
  }

  expect(board.asks.length).toBe(50)
  expect(ask(board, 1).state).toBe('working')
})
