// What a row says. Words only: no drawing and no state.

import type { Ask, Range } from '../types'
import { isShortOfPlan } from './asks'

const MINUTE = 60_000

const inHours = (minutes: number) => {
  const rest = minutes % 60

  return `${Math.floor(minutes / 60)} h${rest === 0 ? '' : ` ${rest} min`}`
}

/** A time that has passed: `35 s`, `12 min`, `1 h 5 min`. */
export const spentText = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE)

  if (minutes < 1) {
    return `${Math.floor(ms / 1000)} s`
  }

  return minutes < 60 ? `${minutes} min` : inHours(minutes)
}

/** A time that is expected, rounded so it does not look exact. */
const roughly = (ms: number): { count: number; unit: string } => {
  if (ms < 50_000) {
    return { count: Math.max(10, Math.round(ms / 10_000) * 10), unit: 's' }
  }

  const minutes = Math.round(ms / MINUTE)

  return minutes < 60
    ? { count: minutes, unit: 'min' }
    : { count: Math.round(minutes / 30) / 2, unit: 'h' }
}

export const rangeText = ({ low, high }: Range): string => {
  const from = roughly(low)
  const to = roughly(high)

  if (from.count === to.count && from.unit === to.unit) {
    return `${to.count} ${to.unit}`
  }

  return from.unit === to.unit
    ? `${from.count} to ${to.count} ${to.unit}`
    : `${from.count} ${from.unit} to ${to.count} ${to.unit}`
}

/** What is left of the expected time, or that it has run out. */
export const leftText = (expected: Range, spent: number): string => {
  if (spent >= expected.high) {
    return `longer than expected (${rangeText(expected)})`
  }

  const low = expected.low - spent
  const high = expected.high - spent

  // A short end far below the long one tells the person nothing.
  if (low < Math.max(10_000, high / 5)) {
    const { count, unit } = roughly(high)

    return `up to ${count} ${unit} left`
  }

  return `about ${rangeText({ low, high })} left`
}

const count = (many: number, noun: string) =>
  `${many} ${noun}${many === 1 ? '' : 's'}`

/** The right end of an ask at work: time spent and what is left. */
export const timeText = ({ expected, spentMs }: Ask): string =>
  expected === null
    ? spentText(spentMs)
    : `${spentText(spentMs)}, ${leftText(expected, spentMs)}`

/** What a session waits for, by the engine's word for it. */
const WAITS: Record<string, string> = {
  'permission prompt': 'your permission',
  'sandbox request': 'your permission',
  'worker request': 'your permission for an agent',
  'input needed': 'your answer',
  'goal proposal': 'your answer about a goal',
  'dialog open': 'you to close a dialog',
}

/** A word that a later version brings says at least whose turn it is. */
const waitText = (waitingFor: string): string =>
  `Waiting for ${WAITS[waitingFor] ?? 'you'}`

/** The agents at work and what each one does; null while there is none. */
export const agentsText = ({ agents }: Ask): string | null => {
  if (agents.length === 0) {
    return null
  }

  const known = agents.filter(doing => doing !== '')

  return `${count(agents.length, 'agent')} at work${known.length === 0 ? '' : `: ${known.join(', ')}`}`
}

/**
 * Where an ask at work stands; null while there is nothing to say. `waitingFor`
 * is what the person holds it up with, null when they do not.
 */
export const stepText = (ask: Ask, waitingFor: string | null): string | null => {
  const { finished, steps } = ask
  const total = steps.length
  const wait = waitingFor === null ? null : waitText(waitingFor)

  // Its agents are named on a line of their own.
  if (ask.state === 'background') {
    return wait ?? 'Answered, agents still at work'
  }

  if (total === 0) {
    return wait
  }

  if (finished >= total) {
    return wait === null
      ? `All ${total} steps finished, writing the answer`
      : `${wait}, all steps finished`
  }

  const step = `tep ${finished + 1} of ${total}: ${steps[finished] ?? ''}`

  return wait === null ? `S${step}` : `${wait} at s${step}`
}

/** How an ask ended: a word for the state and the rest of the sentence. */
export const resultText = (ask: Ask): { word: string; rest: string } => {
  const total = ask.steps.length
  const at = Math.min(ask.finished + 1, total)
  const spent = spentText(ask.spentMs)
  const place = total === 0 ? '' : ` at step ${at} of ${total}`

  switch (ask.state) {
    case 'done': {
      if (isShortOfPlan(ask)) {
        return { word: 'Answered', rest: `${place} after ${spent}` }
      }

      const guess = ask.firstExpected

      return {
        word: 'Done',
        rest: ` in ${spent}${guess === null ? '' : `, guessed ${rangeText(guess)}`}`,
      }
    }
    case 'stopped':
      return { word: 'Stopped', rest: `${place} after ${spent}` }
    case 'failed':
      return { word: 'Error', rest: `${place} after ${spent}` }
    default:
      return { word: 'At work', rest: ` for ${spent}` }
  }
}
