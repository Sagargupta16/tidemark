// How long an ask will take. Every rule here is plain arithmetic on numbers it
// is given, so it can be tested alone. All times are working time in ms.
//
// The rules were chosen by a back-test on 4,180 past asks and 162 step lists;
// docs/how-it-works.md has the numbers and what could not be tested.

import type { Range, Sample } from '../types'

/**
 * Working time of past asks in seconds, from short to long: the starting point
 * on a computer with no records yet, taken from one developer's sessions. Each
 * value stands for one fortieth of them, so they count as 40 asks beside the
 * recorded ones.
 */
const PAST_SECONDS = [
  4, 10, 14, 18, 22, 27, 32, 37, 44, 50, 58, 66, 76, 85, 96, 111, 127, 146,
  168, 190, 210, 231, 258, 294, 338, 392, 457, 523, 610, 704, 803, 887, 1014,
  1175, 1356, 1595, 2009, 2519, 3605, 6071,
]

export const PAST_MS = PAST_SECONDS.map(seconds => seconds * 1000)

const byValue = (a: number, b: number) => a - b

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

/** The value below which the share `q` of a sorted list lies. */
export const quantile = (sorted: readonly number[], q: number): number => {
  const place = (sorted.length - 1) * q
  const index = Math.floor(place)
  const low = sorted[index] ?? 0
  const high = sorted[index + 1] ?? low

  return low + (high - low) * (place - index)
}

/** The middle 60% of the past asks that took longer than this one so far. */
export const fromPast = (spent: number, samples: readonly Sample[]): Range => {
  const longer = [...PAST_MS, ...samples.map(sample => sample.ms)]
    .filter(ms => ms > spent)
    .sort(byValue)

  if (longer.length < 5) {
    return { low: spent * 1.15, high: spent * 2.5 }
  }

  return { low: quantile(longer, 0.2), high: quantile(longer, 0.8) }
}

/**
 * Claude's own guess, corrected by how far off its guesses were before.
 * Without records the real time is taken to lie between half and double.
 */
export const fromGuess = (
  guessMs: number,
  samples: readonly Sample[],
): Range => {
  const misses = samples
    .flatMap(({ ms, guessMs: guess }) => (guess ? [Math.log(ms / guess)] : []))
    .sort(byValue)
  const count = misses.length
  const middle = count === 0 ? 0 : quantile(misses, 0.5)
  const spread = (q: number, part: number) =>
    Math.LN2 * (1 - part) + Math.abs(quantile(misses, q) - middle) * part
  // Few records move the middle a little and the width even less.
  const shift = clamp((middle * count) / (count + 3), -Math.log(4), Math.log(4))
  const trust = count / (count + 10)

  return {
    low: guessMs * Math.exp(shift - spread(0.2, trust)),
    high: guessMs * Math.exp(shift + spread(0.8, trust)),
  }
}

/** The pace of the finished steps carried on to the end. */
export const fromPace = (
  spent: number,
  finished: number,
  total: number,
): Range => {
  const rest = (spent * total) / finished - spent + 0.12 * spent + 5000

  return finished >= total
    ? { low: spent + rest * 0.12, high: spent + rest * 3 }
    : { low: spent + rest * 0.25, high: spent + rest * 2.2 }
}

type Plan = { finished: number; total: number; guessMs: number | null }

/** The total time expected, from the best thing known about the ask. */
export const expectedTotal = (
  { finished, total, guessMs }: Plan,
  spent: number,
  samples: readonly Sample[],
): Range => {
  const held = guessMs === null ? null : fromGuess(guessMs, samples)
  // A guess that has already run out says nothing about the rest.
  const guess = held !== null && held.high > spent ? held : null

  if (total === 0 || finished === 0) {
    return guess === null
      ? fromPast(spent, samples)
      : { low: Math.max(spent, guess.low), high: guess.high }
  }

  const pace = fromPace(spent, finished, total)

  if (guess === null) {
    return pace
  }

  // The more steps are finished, the more their pace counts.
  const share = Math.min(1, finished / total)
  const blend = (a: number, b: number) =>
    Math.max(spent, a ** share * b ** (1 - share))

  return { low: blend(pace.low, guess.low), high: blend(pace.high, guess.high) }
}

/** Whether an ask that brought no news for long needs a new range. */
export const isStale = (expectedAt: number, spent: number): boolean =>
  spent >= Math.max(60_000, expectedAt * 2)
