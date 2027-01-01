// Which prompts are asks, and what happens to an ask from Enter to answer.
// Every function takes the board as it was and returns the board as it is.

import type { Ask, AskState, Board, Sample } from '../types'
import { expectedTotal, isStale } from './estimate'

export const EMPTY: Board = {
  asks: [],
  nextNumber: 1,
  turnId: null,
  countedAt: 0,
  waitingFor: null,
  contextPercent: null,
  idleSince: 0,
  isListOpen: false,
}

const KEPT_ASKS = 50
const TITLE_LENGTH = 160
const DOING_LENGTH = 80
/** Title of an ask that is a picture or a file alone. */
const NO_WORDS = 'An attachment'
/** A longer silence between two counts means the PC slept. */
const LONGEST_GAP_MS = 60_000
/** Time a waiting prompt gets in an idle session before it is given up. */
const IDLE_GRACE_MS = 10_000
/** The same for one that was sent: other hooks can hold its turn up. */
const START_GRACE_MS = 120_000

/** Origins of a prompt a person sent, from this app or through another one. */
const PERSON = new Set([
  'composer',
  'bridge',
  'sdk',
  'unclassified',
  'channel',
  'slack-ping',
])

/** Commands that look after the session and are not work to follow. */
const HOUSEKEEPING = new Set([
  'agents',
  'clear',
  'compact',
  'config',
  'context',
  'cost',
  'doctor',
  'effort',
  'exit',
  'export',
  'fast',
  'help',
  'hooks',
  'ide',
  'login',
  'logout',
  'mcp',
  'memory',
  'model',
  'permissions',
  'plugin',
  'reload-plugins',
  'rename',
  'resume',
  'stats',
  'status',
  'statusline',
  'tasks',
  'theme',
  'usage',
])

/** How a message starts that a program wrote. A paste is still an ask. */
const MACHINE =
  /^<(scheduled-task|task-notification|agent-message|system-reminder|command-|bash-|local-command|cross-session|side-sessions-event|ci-monitor-event)/

/** The command a turn began with, the way the engine writes it down. */
const COMMAND = /^<command-[\s\S]*?<command-name>([^<]+)<\/command-name>/

/** A message that carries on work the person asked for earlier. */
const CARRIES_ON =
  /^(<task-notification|<side-sessions-event|<agent-message [^>]*>\s*\[Subagent hand-back\]|$)/

/** The agent such a message is about, in either of its two forms. */
const REPORTER = /^<agent-message from="([^"]+)"|<task-id>([^<]+)<\/task-id>/

export type Submission = {
  text: string
  origin: string
  isMeta: boolean
  hasAttachment: boolean
  command: string | null
}

/** A text without the notes that the app or the engine adds for the model. */
const withoutNotes = (text: string): string =>
  text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ').trim()

/** How a message begins. A note in front of other words is not its start. */
const opening = (text: string): string => withoutNotes(text) || text.trim()

const isMachineText = (text: string) => MACHINE.test(opening(text))

export const isPerson = (origin: string) => PERSON.has(origin)

export const isAsk = (sent: Submission) =>
  !sent.isMeta &&
  isPerson(sent.origin) &&
  (withoutNotes(sent.text) === ''
    ? sent.hasAttachment
    : !isMachineText(sent.text)) &&
  !(sent.command !== null && HOUSEKEEPING.has(sent.command))

/** On one line. The engine draws no text that holds a control character. */
const flat = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim()

/** A text on one line, a paste left out. */
const oneLine = (text: string): string =>
  flat(
    text.replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content[^>]*>/g, ' '),
  )

/** A text on one line, a paste in it and every tag left out. */
const withPaste = (text: string): string => flat(text.replace(/<[^>]*>/g, ' '))

/** The person's own words, or the paste when there is nothing else. */
const ownWords = (text: string): string =>
  oneLine(withoutNotes(text)) || withPaste(withoutNotes(text))

export const titleOf = (text: string): string =>
  ownWords(text).slice(0, TITLE_LENGTH) || NO_WORDS

export const isRunning = ({ state }: Ask) =>
  state === 'working' || state === 'background'

export const isOpen = (ask: Ask) => isRunning(ask) || ask.state === 'queued'

/** Sent, and no turn has begun for it: a command may never need one. */
export const isUnbegun = ({ state, turnId }: Ask) =>
  state === 'working' && turnId === null

/** What the session itself waits for, never an agent. */
const OF_SESSION = new Set(['dialog open', 'goal proposal'])

/**
 * Whether the person keeps this ask from going on: the ones at work in a turn,
 * or, when there is none, those whose agents are still at work.
 */
export const isHeld = ({ asks, waitingFor }: Board, { state }: Ask) =>
  waitingFor !== null &&
  (state === 'working' ||
    (state === 'background' &&
      !OF_SESSION.has(waitingFor) &&
      !asks.some(ask => ask.state === 'working' && !isUnbegun(ask))))

/** Its last step has not begun: an answer now is not the end of the plan. */
export const isShortOfPlan = ({ finished, steps }: Ask) =>
  finished + 1 < steps.length

const change = (
  board: Board,
  isMeant: (ask: Ask) => boolean,
  how: (ask: Ask) => Ask,
): Board => ({
  ...board,
  asks: board.asks.map(ask => (isMeant(ask) ? how(ask) : ask)),
})

const newest = (board: Board, isMeant: (ask: Ask) => boolean) =>
  board.asks.findLast(isMeant)

/** The ask a turn took up last, of those meant. */
const latest = (board: Board, isMeant: (ask: Ask) => boolean) =>
  board.asks
    .filter(ask => ask.turnId !== null && isMeant(ask))
    .sort((a, b) => a.beganAt - b.beganAt)
    .at(-1)

const isCommand = ({ title }: Ask) => title.startsWith('/')

/** Letters of the scripts that put a space between two words, and digits. */
const LETTER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}_]/u

/** Whether a text holds a title as whole words: `test` is not in `latest`. */
const holds = (text: string, title: string): boolean => {
  const isInWord = (at: number) =>
    LETTER.test(text[at - 1] ?? '') && LETTER.test(text[at] ?? '')
  // A long title was cut, so it can end inside a word.
  const isCut = title.length === TITLE_LENGTH

  for (let at = text.indexOf(title); at !== -1; at = text.indexOf(title, at + 1)) {
    if (!isInWord(at) && (isCut || !isInWord(at + title.length))) {
      return true
    }
  }

  return false
}

/** A later ask holds all its words: the person took it back to change it. */
const isTakenBack = ({ number, title }: Ask, asks: readonly Ask[]) =>
  asks.some(one => one.number > number && holds(one.title, title))

/** A later ask begins with its words, the last one perhaps half typed. */
const isHalfTyped = ({ number, title }: Ask, asks: readonly Ask[]) =>
  title.includes(' ') &&
  asks.some(one => one.number > number && one.title.startsWith(title))

/**
 * The asks that wait in line. It moves in order, so one still waiting behind an
 * ask that has begun was taken back too. A command says nothing about the
 * order: it gets its number when it runs, not when it was typed.
 */
export const inLine = ({ asks }: Board): Ask[] => {
  const waiting = asks.filter(({ state }) => state === 'queued')
  const begun = asks.findLast(ask => ask.turnId !== null && !isCommand(ask))

  return waiting.filter(
    ask =>
      !isTakenBack(ask, waiting) &&
      !isHalfTyped(ask, waiting) &&
      ask.number > (begun?.number ?? 0),
  )
}

/** The asks with a row: those at work, else all that ended with one turn. */
export const inView = (board: Board): Ask[] => {
  // Some commands need no turn, so a row begins with one.
  const running = board.asks.filter(
    ask => isRunning(ask) && ask.turnId !== null,
  )
  const last = latest(board, ask => !isOpen(ask))

  return running.length > 0
    ? running
    : board.asks.filter(ask => !isOpen(ask) && ask.turnId === last?.turnId)
}

/** Adds the time since the last count to every ask that is being worked on. */
export const counted = (board: Board, now: number): Board => {
  const gap = now - board.countedAt
  const isTime = board.waitingFor === null && gap > 0 && gap <= LONGEST_GAP_MS

  return {
    ...(isTime
      ? change(board, isRunning, ask => ({
          ...ask,
          spentMs: ask.spentMs + gap,
        }))
      : board),
    countedAt: now,
  }
}

/** A range is made once and held, so what is left of it counts down. */
const expecting = (ask: Ask, samples: readonly Sample[]): Ask => ({
  ...ask,
  expected: expectedTotal(
    { finished: ask.finished, total: ask.steps.length, guessMs: ask.guessMs },
    ask.spentMs,
    samples,
  ),
  expectedAt: ask.spentMs,
})

/** The newest asks. One that is still open is never left out. */
const kept = (asks: readonly Ask[]): Ask[] => {
  const surplus = asks
    .filter(ask => !isOpen(ask))
    .slice(0, Math.max(0, asks.length - KEPT_ASKS))

  return asks.filter(ask => !surplus.includes(ask))
}

const added = (
  board: Board,
  title: string,
  state: AskState,
  turnId: string | null,
  now: number,
  samples: readonly Sample[],
): Board => {
  const ask: Ask = {
    number: board.nextNumber,
    title,
    state,
    startedAt: now,
    beganAt: now,
    endedAt: null,
    spentMs: 0,
    turnId,
    steps: [],
    finished: 0,
    guessMs: null,
    firstGuessMs: null,
    ticks: [],
    expected: null,
    expectedAt: 0,
    firstExpected: null,
    agentIds: [],
    agents: [],
  }

  return {
    ...board,
    asks: kept([...board.asks, expecting(ask, samples)]),
    nextNumber: board.nextNumber + 1,
    // Its turn gets time to begin, counted from now.
    idleSince: board.idleSince === null ? null : now,
  }
}

/** Enter was pressed on an ask, from an idle session or over a running turn. */
export const submitted = (
  board: Board,
  text: string,
  isMidTurn: boolean,
  now: number,
  samples: readonly Sample[],
): Board =>
  added(
    counted(board, now),
    titleOf(text),
    isMidTurn ? 'queued' : 'working',
    null,
    now,
    samples,
  )

/** The ask is being worked on in this turn, from now on. */
const takenUp = (ask: Ask, turnId: string | null, now: number): Ask => ({
  ...ask,
  state: 'working',
  turnId,
  beganAt: now,
  endedAt: null,
  // A queued ask begins now, not when it was typed.
  startedAt: ask.state === 'queued' ? now : ask.startedAt,
})

/** The asks whose words are in a text. */
const inside = (asks: readonly Ask[], text: string): Ask[] => {
  const named = asks.filter(({ title }) => holds(text, title))

  return named.filter(ask => !isTakenBack(ask, named))
}

/** The asks still waiting for a turn that one with these first words is for. */
const sentAs = (
  waiting: readonly Ask[],
  text: string,
  isTyped: boolean,
): Ask[] => {
  const [, command] = COMMAND.exec(opening(text)) ?? []

  if (command !== undefined) {
    const typed = waiting.filter(isCommand)
    const own =
      typed.find(({ title }) => title.split(' ')[0] === command) ??
      typed.findLast(isUnbegun) ??
      typed[0]

    return own === undefined ? [] : [own]
  }

  const title = titleOf(text)
  const same = waiting.findLast(ask => ask.title === title)

  // A picture alone can come with a note in front, which reads like a program.
  if (isMachineText(text)) {
    return same !== undefined && title === NO_WORDS ? [same] : []
  }

  const line = waiting.filter(({ state }) => state === 'queued')
  const named = inside(line, ownWords(text))
  // A turn can start with other words than the ones typed.
  const sent =
    isTyped && !CARRIES_ON.test(opening(text))
      ? waiting.findLast(isUnbegun)
      : undefined

  return same ? [same] : named.length > 0 ? named : sent ? [sent] : []
}

/** A turn began: for a new ask, or to carry on one that had answered. */
export const started = (
  before: Board,
  text: string,
  turnId: string,
  isTyped: boolean,
  now: number,
  samples: readonly Sample[],
): Board => {
  const board = {
    ...counted(before, now),
    turnId,
    idleSince: null,
    // The context can have been compacted since: the next tick reads it.
    contextPercent: null,
  }
  const takeUp = (asks: readonly Ask[]) =>
    change(
      board,
      ask => asks.includes(ask),
      ask => takenUp(ask, turnId, now),
    )

  const waiting = board.asks.filter(ask => ask.turnId === null)
  const own = sentAs(waiting, text, isTyped)

  if (own.length > 0) {
    const first = Math.min(...own.map(({ number }) => number))
    const next = takeUp(own)

    // Prompts begin in order: one sent before these needed no turn.
    return {
      ...next,
      asks: next.asks.filter(ask => !isUnbegun(ask) || ask.number > first),
    }
  }

  if (CARRIES_ON.test(opening(text))) {
    const [, sender, task] = REPORTER.exec(opening(text)) ?? []
    const id = sender ?? task ?? ''
    const shown = inView(board)
    const last =
      newest(board, ask => ask.agentIds.includes(id)) ??
      latest(board, ask => ask.state === 'background') ??
      // A command left running has no owner. Two asks can end with one turn:
      // the one that still has steps to go is the one it is for.
      latest(board, ask => shown.includes(ask) && isShortOfPlan(ask)) ??
      latest(board, () => true)

    return last === undefined ? board : takeUp([last])
  }

  return isTyped && !isMachineText(text)
    ? added(board, titleOf(text), 'working', turnId, now, samples)
    : board
}

/**
 * A prompt typed over a running turn reached the model inside that turn. The
 * engine wraps it in a note to the model, so its title is somewhere in the text.
 */
export const delivered = (before: Board, text: string, now: number): Board => {
  const board = counted(before, now)
  const queued = board.asks.filter(({ state }) => state === 'queued')
  const named = inside(queued, `${oneLine(text)} ${withPaste(text)}`)
  // A picture alone has no words to find: then it is the one sent first.
  const own =
    named.length > 0
      ? named
      : queued.filter(({ title }) => title === NO_WORDS).slice(0, 1)

  return change(
    board,
    ask => own.includes(ask),
    ask => takenUp(ask, board.turnId, now),
  )
}

export type StepsCall = {
  ask?: unknown
  steps?: unknown
  at?: unknown
  minutes?: unknown
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const stepNames = (value: unknown): string[] | null => {
  const names = Array.isArray(value)
    ? value
        .filter(name => typeof name === 'string')
        .map(name => flat(name).slice(0, 80))
        .filter(name => name !== '')
        .slice(0, 12)
    : []

  return names.length === 0 ? null : names
}

/**
 * The ask a steps call is about. One that it names is that one or none: an ask
 * that had answered is open again when a turn goes on with it, as after news of
 * a command left running. Without a number it is the newest ask of the turn,
 * for a step alone the newest that has a plan.
 */
export const meant = (board: Board, call: StepsCall): Ask | undefined => {
  if (isNumber(call.ask)) {
    return newest(
      board,
      ask =>
        ask.number === call.ask && (isOpen(ask) || board.turnId !== null),
    )
  }

  const isOfTurn = ({ state, turnId }: Ask) =>
    state === 'working' && turnId === board.turnId
  const isStepAlone = isNumber(call.at) && stepNames(call.steps) === null

  return (
    newest(board, ask => isStepAlone && isOfTurn(ask) && ask.steps.length > 0) ??
    newest(board, isOfTurn) ??
    newest(board, ask => isRunning(ask) && !isUnbegun(ask))
  )
}

/** Claude sent a step list, a finished step or a new guess. */
export const planned = (
  before: Board,
  call: StepsCall,
  now: number,
  samples: readonly Sample[],
): Board => {
  const board = counted(before, now)
  const target = meant(board, call)

  if (target === undefined) {
    return board
  }

  return change(
    board,
    ask => ask.number === target.number,
    named => {
      const ask = isRunning(named) ? named : takenUp(named, board.turnId, now)
      const steps = stepNames(call.steps) ?? ask.steps
      const finished = Math.min(
        steps.length,
        isNumber(call.at) ? Math.max(0, Math.round(call.at) - 1) : ask.finished,
      )
      const guessMs =
        isNumber(call.minutes) && call.minutes > 0
          ? call.minutes * 60_000
          : ask.guessMs
      const next = expecting(
        {
          ...ask,
          steps,
          finished,
          guessMs,
          firstGuessMs: ask.firstGuessMs ?? guessMs,
          ticks: [
            ...ask.ticks.slice(0, finished),
            ...Array.from(
              { length: Math.max(0, finished - ask.ticks.length) },
              () => ask.spentMs,
            ),
          ],
        },
        samples,
      )

      return { ...next, firstExpected: ask.firstExpected ?? next.expected }
    },
  )
}

export type Agent = {
  id: string
  startTime: number
  isRunning: boolean
  /** Its latest progress in a few words, or what it was called for. */
  doing: string
  /** The id of its model. */
  model: string
  /** The agent that started it; none when the main conversation did. */
  parentId?: string | undefined
}

/**
 * The session's agents, each with the ask that started it: the one a turn had
 * taken up last by then. An agent stays with its ask when a report of another
 * one has begun a new turn.
 */
export const withAgents = (board: Board, agents: readonly Agent[]): Board => {
  const owners = new Map(
    board.asks.flatMap(ask => ask.agentIds.map(id => [id, ask.number] as const)),
  )

  for (const { id, parentId, startTime } of agents) {
    const owner =
      owners.get(id) ??
      owners.get(parentId ?? '') ??
      latest(board, ask => ask.beganAt <= startTime)?.number

    if (owner !== undefined) {
      owners.set(id, owner)
    }
  }

  const isOf = (ask: Ask, id: string) => owners.get(id) === ask.number
  const known = new Set(board.asks.flatMap(({ agentIds }) => agentIds))
  const atWork = board.asks.flatMap(ask => ask.agents)
  // Its start time stays that of its first run, so a later run begins now.
  const sinceOf = ({ id, startTime }: Agent) =>
    atWork.find(one => one.id === id)?.since ??
    (known.has(id) ? board.countedAt : startTime)

  return {
    ...board,
    asks: board.asks.map(ask => ({
      ...ask,
      agentIds: [...owners.keys()].filter(id => isOf(ask, id)),
      agents: agents
        .filter(({ id, isRunning }) => isRunning && isOf(ask, id))
        .map(agent => ({
          id: agent.id,
          doing: flat(agent.doing).slice(0, DOING_LENGTH),
          model: agent.model,
          since: sinceOf(agent),
        })),
    })),
  }
}

/**
 * An agent began to work, for the first time or again. It works for the ask
 * whose turn called it or sent it a message; news of its own background work
 * leaves it where it was. An ask that has answered is open again while an agent
 * of it works.
 */
export const agentStarted = (
  before: Board,
  { id, parentId }: Agent,
  agents: readonly Agent[],
  text: string,
  now: number,
): Board => {
  const board = {
    ...counted(before, now),
    // With no ask open there was no tick, so what the last one read is old.
    contextPercent: before.asks.some(isOpen) ? before.contextPercent : null,
  }
  const isCalled =
    parentId === undefined && !text.includes('<task-notification')
  const caller = isCalled
    ? latest(board, ({ state }) => state === 'working')
    : undefined
  const isOwner = (ask: Ask) =>
    caller === undefined ? ask.agentIds.includes(id) : ask === caller
  const given = change(
    board,
    () => true,
    ask => ({
      ...ask,
      agentIds: [
        ...ask.agentIds.filter(one => one !== id),
        ...(isOwner(ask) ? [id] : []),
      ],
      // Still listed when it goes on before a tick: this run is a new one.
      agents: ask.agents.filter(one => one.id !== id),
    }),
  )

  return change(
    withAgents(given, agents),
    ask =>
      ask.state === 'done' && ask.agents.length > 0 && ask.agentIds.includes(id),
    ask => ({ ...ask, state: 'background', endedAt: null }),
  )
}

/** The turn ended. An answer with agents still at work is not the end. */
export const completed = (
  before: Board,
  turnId: string,
  reason: string,
  now: number,
): Board => {
  const endState = (ask: Ask): AskState => {
    if (reason === 'answer') {
      return ask.agents.length > 0 ? 'background' : 'done'
    }

    return reason === 'aborted' ? 'stopped' : 'failed'
  }

  return {
    ...change(
      counted(before, now),
      ask => ask.state === 'working' && ask.turnId === turnId,
      ask => {
        const state = endState(ask)

        return { ...ask, state, endedAt: state === 'background' ? null : now }
      },
    ),
    turnId: null,
    idleSince: now,
  }
}

/** The session began or stopped waiting for the person, or went idle. */
export const sessionIs = (
  before: Board,
  status: string,
  waitingFor: string | undefined,
  now: number,
): Board => ({
  ...counted(before, now),
  waitingFor: status === 'waiting' ? (waitingFor ?? '') : null,
  idleSince: status === 'idle' ? (before.idleSince ?? now) : null,
})

/** The prompt was refused on its way in, so there is nothing to follow. */
export const refused = (board: Board, number: number): Board => ({
  ...board,
  asks: board.asks.filter(ask => ask.number !== number),
})

/** Every few seconds while an ask is open: time, ranges and loose ends. */
export const ticked = (
  before: Board,
  now: number,
  samples: readonly Sample[],
): Board => {
  const board = counted(before, now)
  const isLongIdle =
    board.idleSince !== null && now - board.idleSince > IDLE_GRACE_MS
  const isLost = ({ state, turnId }: Ask) =>
    isLongIdle &&
    turnId === null &&
    (state === 'queued' || now - (board.idleSince ?? now) > START_GRACE_MS)
  const isOver = (ask: Ask) =>
    ask.agents.length === 0 &&
    (ask.state === 'background' ||
      (isLongIdle && isOpen(ask) && ask.turnId !== null))

  return {
    ...board,
    asks: board.asks
      // A command that needed no turn, or a waiting prompt taken back.
      .filter(ask => !isLost(ask))
      .map(ask => {
        if (isOver(ask)) {
          return { ...ask, state: 'done' as const, endedAt: now }
        }

        return isRunning(ask) && isStale(ask.expectedAt, ask.spentMs)
          ? expecting(ask, samples)
          : ask
      }),
  }
}

/** What a finished ask teaches the next guess. */
export const sampleOf = (ask: Ask): Sample => ({
  startedAt: ask.startedAt,
  ms: Math.round(ask.spentMs),
  steps: ask.steps.length,
  guessMs: ask.firstGuessMs,
  ticks: ask.ticks.map(Math.round),
})
