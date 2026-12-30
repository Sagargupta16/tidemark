// The numbers kept from finished asks, so the next guess is better. The store
// is shared by all sessions and can hold what an older version wrote.

import type { Sample } from '../types'

const KEPT = 200

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const isSample = (value: unknown): value is Sample => {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const { startedAt, ms, steps, guessMs, ticks } = value as Partial<Sample>

  return (
    isCount(startedAt) &&
    isCount(ms) &&
    ms > 0 &&
    isCount(steps) &&
    (guessMs === null || (isCount(guessMs) && guessMs > 0)) &&
    Array.isArray(ticks)
  )
}

export const samplesIn = (stored: unknown): Sample[] =>
  Array.isArray(stored) ? stored.filter(isSample) : []

/** An ask that was carried on replaces what it left the first time. */
export const withSamples = (
  held: readonly Sample[],
  fresh: readonly Sample[],
): Sample[] =>
  [
    ...held.filter(
      one => !fresh.some(({ startedAt }) => startedAt === one.startedAt),
    ),
    ...fresh.filter(isSample),
  ].slice(-KEPT)
