import { describe, expect, test } from 'claude-code/testing'

import { leftText } from '../hooks/text'

const SEC = 1000
const MIN = 60 * SEC

describe('the time left', () => {
  test('is a range that counts down', () => {
    const expected = { low: 6 * MIN, high: 12 * MIN }

    expect(leftText(expected, 0)).toBe('about 6 to 12 min left')
    expect(leftText(expected, 2 * MIN)).toBe('about 4 to 10 min left')
  })

  test('is its long end alone when the short one says little', () => {
    expect(leftText({ low: 40 * SEC, high: 15 * MIN }, 0)).toBe('up to 15 min left')
    expect(leftText({ low: 6 * MIN, high: 12 * MIN }, 5 * MIN)).toBe('up to 7 min left')
    expect(leftText({ low: 50 * SEC, high: 70 * SEC }, 45 * SEC)).toBe('up to 30 s left')
  })

  test('says so when it has run out', () => {
    expect(leftText({ low: 6 * MIN, high: 12 * MIN }, 13 * MIN)).toBe(
      'longer than expected (6 to 12 min)',
    )
  })
})
