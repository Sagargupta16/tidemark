import { describe, expect, test } from 'claude-code/testing'

import { EMPTY, planned, submitted } from '../hooks/asks'
import { lengthsOf, partsOf, pictureOf, sizeIn } from '../hooks/bar'

const T0 = 1_800_000_000_000

const askAt = (steps: string[], at: number) => {
  const board = submitted(EMPTY, 'build it', false, T0, [])
  const [ask] = planned(board, { steps, at }, T0, []).asks

  if (ask === undefined) {
    throw new Error('no ask')
  }

  return ask
}

describe('the parts of the bar', () => {
  test('are one for each step', () => {
    expect(partsOf(askAt(['a', 'b', 'c', 'd'], 3))).toEqual([
      'finished',
      'finished',
      'current',
      'ahead',
    ])
  })

  test('are all finished while the answer is written', () => {
    expect(partsOf(askAt(['a', 'b'], 3))).toEqual(['finished', 'finished'])
  })
})

describe('the line in the terminal', () => {
  test('is as wide as asked, blanks between the parts included', () => {
    for (let count = 2; count <= 12; count += 1) {
      const lengths = lengthsOf(count, 28)
      const width = lengths.reduce((sum, one) => sum + one, 0) + count - 1

      expect(lengths.length).toBe(count)
      expect(width).toBe(28)
    }
  })

  test('has parts that differ by one cell at most', () => {
    const lengths = lengthsOf(10, 28)

    expect(Math.max(...lengths) - Math.min(...lengths) <= 1).toBe(true)
  })

  test('keeps every step visible where there is little room', () => {
    expect(lengthsOf(12, 10).every(length => length === 1)).toBe(true)
  })
})

describe('the picture in the apps', () => {
  const kinds = (source: string) =>
    [...source.matchAll(/<rect class="(\w+)"/g)].map(match => match[1])

  test('shows each step once and stays inside its frame', () => {
    const size = sizeIn(88)
    const source = pictureOf(partsOf(askAt(['a', 'b', 'c'], 2)), false, size)
    const ends = [...source.matchAll(/x="([\d.]+)" width="([\d.]+)"/g)].map(
      ([, x, width]) => Number(x) + Number(width),
    )

    expect(kinds(source)).toEqual(['finished', 'current', 'ahead'])
    expect(Math.max(...ends) <= size.width + 0.1).toBe(true)
  })

  test('turns the step at work amber while Claude waits', () => {
    const source = pictureOf(partsOf(askAt(['a', 'b', 'c'], 2)), true, sizeIn(88))

    expect(kinds(source)).toEqual(['finished', 'held', 'ahead'])
  })

  test('is shorter in a narrow window, so the step has room beside it', () => {
    expect(sizeIn(40).width < sizeIn(88).width).toBe(true)
  })
})
