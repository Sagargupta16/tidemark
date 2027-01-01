import { describe, expect, test } from 'claude-code/testing'

import { agentsText, leftText, stepText } from '../hooks/text'
import type { Ask } from '../types'

const SEC = 1000
const MIN = 60 * SEC

const ask = (more: Partial<Ask> = {}): Ask => ({
  number: 1,
  title: 'build it',
  state: 'working',
  startedAt: 0,
  beganAt: 0,
  spentMs: 0,
  turnId: 't1',
  steps: ['Read', 'Write'],
  finished: 1,
  guessMs: null,
  firstGuessMs: null,
  ticks: [],
  expected: null,
  expectedAt: 0,
  firstExpected: null,
  agentIds: [],
  agents: [],
  ...more,
})

describe('the step', () => {
  test('says what the person holds it up with', () => {
    expect(stepText(ask(), null)).toBe('Step 2 of 2: Write')
    expect(stepText(ask(), 'permission prompt')).toBe(
      'Waiting for your permission at step 2 of 2: Write',
    )
    expect(stepText(ask(), 'input needed')).toBe(
      'Waiting for your answer at step 2 of 2: Write',
    )
    expect(stepText(ask({ finished: 2 }), 'dialog open')).toBe(
      'Waiting for you to close a dialog, all steps finished',
    )
    expect(stepText(ask({ steps: [] }), 'worker request')).toBe(
      'Waiting for your permission for an agent',
    )
  })

  test('says that the answer is there while agents go on', () => {
    const answered = ask({ state: 'background', agents: ['Read the routes'] })

    expect(stepText(answered, null)).toBe('Answered, agents still at work')
    expect(stepText(answered, 'permission prompt')).toBe('Waiting for your permission')
  })

  test('says whose turn it is when the reason is missing or new', () => {
    expect(stepText(ask({ steps: [] }), '')).toBe('Waiting for you')
    expect(stepText(ask({ steps: [] }), 'something new')).toBe('Waiting for you')
  })
})

describe('the agents', () => {
  test('are counted and named', () => {
    expect(agentsText(ask())).toBe(null)
    expect(agentsText(ask({ agents: ['Read the routes'] }))).toBe(
      '1 agent at work: Read the routes',
    )
    expect(agentsText(ask({ agents: ['Read the routes', 'Check the tests'] }))).toBe(
      '2 agents at work: Read the routes, Check the tests',
    )
  })

  test('are counted alone when nothing says what they do', () => {
    expect(agentsText(ask({ agents: ['', ''] }))).toBe('2 agents at work')
    expect(agentsText(ask({ agents: ['', 'Check the tests'] }))).toBe(
      '2 agents at work: Check the tests',
    )
  })
})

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
