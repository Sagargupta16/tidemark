// The bar in the box: one part per step, so it shows a count and never a guess.
// The terminal draws it as a line of characters, the apps as a picture.

import type { Ask } from '../types'

export type Part = 'finished' | 'current' | 'ahead'

export const partsOf = ({ steps, finished }: Ask): Part[] =>
  steps.map((_, index) =>
    index < finished ? 'finished' : index === finished ? 'current' : 'ahead',
  )

/** Where each of `count` equal parts begins and ends, a gap between two. */
const spansOf = (count: number, width: number, gap: number) => {
  const size = (width - gap * (count - 1)) / count

  return Array.from({ length: count }, (_, index) => {
    const from = index * (size + gap)

    return { from, to: from + size }
  })
}

/** Characters for each part on a line of `width` cells, one blank between. */
export const lengthsOf = (count: number, width: number): number[] =>
  spansOf(count, width, 1).map(({ from, to }) =>
    Math.max(1, Math.round(to) - Math.round(from)),
  )

/** Size of the picture. In a narrow window it leaves room for the step's words. */
export const sizeIn = (columns: number) => ({
  width: columns < 60 ? 120 : 200,
  height: 6,
})

const STYLE = `rect{height:6px}
.finished{fill:#3b82f6}
.ahead{fill:#8b95a5;opacity:.35}
.current{fill:#3b82f6;animation:pulse 1.4s ease-in-out infinite}
.held{fill:#f59e0b}
@keyframes pulse{0%,100%{opacity:.3}50%{opacity:1}}`

/** The same bar as a picture: the step at work pulses, a held one is amber. */
export const pictureOf = (
  parts: readonly Part[],
  isHeld: boolean,
  { width, height }: ReturnType<typeof sizeIn>,
): string => {
  const drawn = spansOf(parts.length, width, 4).map(({ from, to }, index) => {
    const part = parts[index]
    const kind = part === 'current' && isHeld ? 'held' : part

    return `<rect class="${kind}" x="${from.toFixed(1)}" width="${(to - from).toFixed(1)}" height="${height}" rx="3"/>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>${STYLE}</style>${drawn.join('')}</svg>`
}
