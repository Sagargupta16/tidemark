import { describe, expect, test } from 'claude-code/testing'

import { agentsText, contextText, leftText, stepText } from '../hooks/text'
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
  endedAt: null,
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
    const answered = ask({ state: 'background', agents: [at('Read the routes')] })

    expect(stepText(answered, null)).toBe('Answered, agents still at work')
    expect(stepText(answered, 'permission prompt')).toBe('Waiting for your permission')
  })

  test('says whose turn it is when the reason is missing or new', () => {
    expect(stepText(ask({ steps: [] }), '')).toBe('Waiting for you')
    expect(stepText(ask({ steps: [] }), 'something new')).toBe('Waiting for you')
  })
})

const at = (doing: string, model = '', since = 0) => ({ id: doing, doing, model, since })

describe('the agents', () => {
  test('are counted and named, each with its model and time', () => {
    const agents = [
      at('Read the routes', 'us.anthropic.claude-haiku-5-5', 0),
      at('Check the tests', 'claude-opus-5-6', 80 * SEC),
    ]

    expect(agentsText(ask(), 2 * MIN)).toBe(null)
    expect(agentsText(ask({ agents }), 2 * MIN)).toBe(
      '2 agents at work: Read the routes (haiku, 2 min), Check the tests (opus, 40 s)',
    )
  })

  test('leave out a model whose name says nothing', () => {
    for (const model of ['', 'arn:aws:bedrock:us-east-1:1:inference-profile/x', 'glm-5']) {
      expect(agentsText(ask({ agents: [at('Read', model)] }), 5 * SEC)).toBe(
        '1 agent at work: Read (5 s)',
      )
    }

    const old = ask({ agents: [at('Read', 'claude-3-5-haiku-20241022', 5 * SEC)] })
    expect(agentsText(old, 0)).toBe('1 agent at work: Read (haiku, 0 s)')
  })

  test('are counted alone when nothing says what they do', () => {
    expect(agentsText(ask({ agents: [at(''), at('')] }), 0)).toBe('2 agents at work')
    expect(agentsText(ask({ agents: [at(''), at('Check the tests')] }), 0)).toBe(
      '2 agents at work: Check the tests (0 s)',
    )
  })
})

test('the context is named only when it is nearly full', () => {
  expect(contextText(null)).toBe(null)
  expect(contextText(79)).toBe(null)
  expect(contextText(80)).toBe('context 80% full')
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
