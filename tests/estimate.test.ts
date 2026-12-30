import { describe, expect, test } from 'claude-code/testing'

import {
  expectedTotal,
  fromGuess,
  fromPace,
  fromPast,
  isStale,
} from '../hooks/estimate'
import type { Sample } from '../types'

const MIN = 60_000

const sample = (ms: number, guessMs: number | null): Sample => ({
  startedAt: ms,
  ms,
  steps: 0,
  guessMs,
  ticks: [],
})

const near = (value: number, wanted: number, share = 0.05) =>
  Math.abs(value - wanted) <= wanted * share

describe('past asks', () => {
  test('a new ask gets the middle 60% of all past asks', () => {
    const range = fromPast(0, [])

    expect(near(range.low, 0.7 * MIN, 0.1)).toBe(true)
    expect(near(range.high, 15.8 * MIN, 0.1)).toBe(true)
  })

  test('time already spent rules out the shorter past asks', () => {
    const range = fromPast(4 * MIN, [])

    expect(near(range.low, 6.5 * MIN, 0.1)).toBe(true)
    expect(near(range.high, 32.5 * MIN, 0.1)).toBe(true)
  })

  test('an ask longer than nearly all past ones still gets a range', () => {
    const range = fromPast(100 * MIN, [])

    expect(near(range.low, 115 * MIN, 0.001)).toBe(true)
    expect(near(range.high, 250 * MIN, 0.001)).toBe(true)
  })
})

describe('the guess', () => {
  test('without records it is taken as half to double', () => {
    const range = fromGuess(10 * MIN, [])

    expect(near(range.low, 5 * MIN, 0.001)).toBe(true)
    expect(near(range.high, 20 * MIN, 0.001)).toBe(true)
  })

  test('guesses that were always too short push the range up', () => {
    const past = Array.from({ length: 20 }, () => sample(30 * MIN, 10 * MIN))
    const range = fromGuess(10 * MIN, past)

    expect(range.low > 15 * MIN).toBe(true)
    expect(range.high < 45 * MIN).toBe(true)
  })

  test('asks without a guess teach nothing about guesses', () => {
    const past = [sample(30 * MIN, null)]

    expect(fromGuess(10 * MIN, past)).toEqual(fromGuess(10 * MIN, []))
  })
})

describe('the pace', () => {
  test('half of the steps in 10 minutes means 13 to 35 minutes', () => {
    const range = fromPace(10 * MIN, 2, 4)

    expect(near(range.low, 12.8 * MIN)).toBe(true)
    expect(near(range.high, 34.8 * MIN)).toBe(true)
  })

  test('with all steps finished only a little is left', () => {
    const range = fromPace(10 * MIN, 4, 4)

    expect(near(range.low, 10.2 * MIN)).toBe(true)
    expect(near(range.high, 13.9 * MIN)).toBe(true)
  })
})

describe('the expected time', () => {
  test('a plan without a finished step follows the guess', () => {
    const plan = { finished: 0, total: 4, guessMs: 10 * MIN }

    expect(near(expectedTotal(plan, 0, []).high, 20 * MIN, 0.001)).toBe(true)
  })

  test('a guess that has run out gives way to past asks', () => {
    const plan = { finished: 0, total: 4, guessMs: 2 * MIN }

    expect(expectedTotal(plan, 5 * MIN, [])).toEqual(fromPast(5 * MIN, []))
  })

  test('finished steps count more the more of them there are', () => {
    const guessMs = 5 * MIN
    const early = expectedTotal({ finished: 1, total: 6, guessMs }, 5 * MIN, [])
    const late = expectedTotal({ finished: 5, total: 6, guessMs }, 5 * MIN, [])
    const pace = (finished: number) => fromPace(5 * MIN, finished, 6).high

    expect(early.high < pace(1) * 0.5).toBe(true)
    expect(near(late.high, pace(5), 0.1)).toBe(true)
  })

  test('it is never shorter than the time already spent', () => {
    for (const finished of [0, 1, 2, 3]) {
      const plan = { finished, total: 3, guessMs: MIN }
      const range = expectedTotal(plan, 1.9 * MIN, [])

      expect(range.low >= 1.9 * MIN).toBe(true)
      expect(range.high > range.low).toBe(true)
    }
  })

  test('a range is made again when the time has doubled', () => {
    expect(isStale(0, 30_000)).toBe(false)
    expect(isStale(0, 60_000)).toBe(true)
    expect(isStale(4 * MIN, 7 * MIN)).toBe(false)
    expect(isStale(4 * MIN, 8 * MIN)).toBe(true)
  })
})
