/** Total working time expected for an ask, in milliseconds. */
export type Range = { low: number; high: number }

/**
 * One finished ask, kept across sessions so the next guess gets better.
 * Numbers only: no prompt text and no step names.
 */
export type Sample = {
  /** When the ask started, which also tells two samples apart. */
  startedAt: number
  /** Working time, waits for the person left out. */
  ms: number
  steps: number
  /** Claude's first guess for the whole ask. */
  guessMs: number | null
  /** Working time at each finished step. */
  ticks: number[]
}

export type AskState =
  | 'queued'
  | 'working'
  | 'background'
  | 'done'
  | 'stopped'
  | 'failed'

/** An agent that works for an ask now. */
export type AgentAtWork = {
  id: string
  /** What it is doing, in a few words; empty when nothing says so. */
  doing: string
  /** The id of its model; empty when the engine names none. */
  model: string
  /** When it began this time: one that had finished can begin again. */
  since: number
}

export type Ask = {
  number: number
  title: string
  state: AskState
  startedAt: number
  /** When a turn last took it up. */
  beganAt: number
  /** When it ended; null while it is open. */
  endedAt: number | null
  /** Working time so far, waits for the person and sleep left out. */
  spentMs: number
  /** The turn that works on it; null until one has started. */
  turnId: string | null
  steps: string[]
  /** Steps finished, never more than there are steps. */
  finished: number
  guessMs: number | null
  firstGuessMs: number | null
  ticks: number[]
  /** Held until something new is known, so the time left counts down. */
  expected: Range | null
  expectedAt: number
  /** The first range made from a step list, to compare with the real time. */
  firstExpected: Range | null
  /** Every background agent it started, to know whose a report is. */
  agentIds: string[]
  /** Those of them that still run. */
  agents: AgentAtWork[]
}

export type Board = {
  asks: Ask[]
  nextNumber: number
  /** The main conversation's turn that runs now. */
  turnId: string | null
  /** The moment up to which working time has been counted. */
  countedAt: number
  /** What the session waits for, in the engine's words; null while it does not. */
  waitingFor: string | null
  /** How full the context is, 100 where it is compacted; null while unknown. */
  contextPercent: number | null
  /** Since when nothing has been at work; null while something is. */
  idleSince: number | null
  isListOpen: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'tidemark': { board: Shaped<Board> }
  }
}
