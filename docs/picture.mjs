// Draws the pictures of the README. The two asks in them are made up; every word
// and number a row shows comes from the plugin's own code. Run it after a change
// to the wording, the times or the bar:
//
//   node docs/picture.mjs

import { writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

// The plugin's files import each other without an ending.
registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, context),
})

const {
  completed,
  delivered,
  EMPTY,
  inLine,
  inView,
  planned,
  started,
  submitted,
  ticked,
} = await import('../hooks/asks.ts')
const { sizeIn } = await import('../hooks/bar.ts')
const { resultText, stepText, timeText } = await import('../hooks/text.ts')

const FIRST = 'Add dark mode'
const SECOND = 'Write the release note'
const STEPS = [
  'Read the code',
  'Add the switch',
  'Store the choice',
  'Run the tests',
  'Check the pages',
]

/** What happens, by the second it happens at. */
const EVENTS = {
  0: (board, now) =>
    started(submitted(board, FIRST, false, now, []), FIRST, 'a', true, now, []),
  15: (board, now) => planned(board, { steps: STEPS, minutes: 8 }, now, []),
  70: (board, now) => planned(board, { at: 2 }, now, []),
  170: (board, now) => planned(board, { at: 3 }, now, []),
  235: (board, now) => planned(board, { at: 4 }, now, []),
  330: (board, now) => planned(board, { at: 5 }, now, []),
  350: (board, now) => submitted(board, SECOND, true, now, []),
  360: (board, now) => delivered(board, SECOND, now),
  425: (board, now) => completed(board, 'a', 'answer', now),
}

/** The seconds that are shown, each with its time in the loop. */
const SCENES = [
  { second: 5, from: 1.5 },
  { second: 40, from: 3.1 },
  { second: 95, from: 4.9 },
  { second: 200, from: 6.5 },
  { second: 260, from: 8.1 },
  { second: 335, from: 9.7 },
  { second: 355, from: 11.2 },
  { second: 385, from: 12.6 },
  { second: 430, from: 14.2 },
]
const END = 18.4
const LOOP = 19
/** The scene a program shows that does not play the animation. */
const STILL = 3

const play = () => {
  const boards = new Map()
  let board = EMPTY

  for (let second = 0; second <= 430; second += 5) {
    const now = second * 1000
    board = ticked(EVENTS[second]?.(board, now) ?? board, now, [])
    boards.set(second, board)
  }

  return SCENES.map(({ second, from }, index) => {
    const held = boards.get(second)
    const asks = inView(held)

    return {
      from,
      to: SCENES[index + 1]?.from ?? END,
      asks,
      next: inLine(held).map(({ title }) => title),
    }
  })
}

const scenes = play()

const THEMES = {
  dark: {
    window: '#262624',
    field: '#30302e',
    edge: '#56564f',
    text: '#f5f4ef',
    dim: '#b4b2a9',
    done: '#7cc48f',
  },
  light: {
    window: '#faf9f5',
    field: '#ffffff',
    edge: '#cfccc0',
    text: '#1b1b19',
    dim: '#5f5d57',
    done: '#28753a',
  },
}

const LAYOUTS = {
  wide: {
    width: 880,
    side: 24,
    inset: 12,
    pad: 18,
    field: 52,
    title: 15.5,
    small: 13.5,
    head: 26,
    line: 27,
    bar: sizeIn(88).width,
  },
  phone: {
    width: 340,
    side: 10,
    inset: 4,
    pad: 12,
    field: 46,
    title: 13.5,
    small: 11.5,
    head: 23,
    line: 24,
    bar: sizeIn(40).width,
  },
}

/** The colors of the bar, as in hooks/bar.ts. */
const BLUE = '#3b82f6'
const GREY = '#8b95a5'

const round = value => Number(value.toFixed(2))
/** A second as its place in the loop, from 0 to 1. */
const share = second => Number((second / LOOP).toFixed(4))
const escaped = text =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** One property over the whole loop. A point is [second, value, moves?]. */
const over = (name, points, tag = 'animate', extra = '') => {
  const all = [[0, points[0][1]], ...points, [LOOP, points.at(-1)[1]]]
  const times = all.map(([second]) => share(second))
  const eases = all
    .slice(1)
    .map(([, , moves]) => (moves ? '.22 1 .36 1' : '0 0 1 1'))

  return `<${tag} attributeName="${name}"${extra} dur="${LOOP}s" repeatCount="indefinite" calcMode="spline" keyTimes="${times.join(';')}" keySplines="${eases.join(';')}" values="${all.map(([, value]) => value).join(';')}"/>`
}

/** Seen from one second to another, gone at once and not blended. */
const seen = (from, to) =>
  over('opacity', [
    [from, 0],
    [from + 0.2, 1],
    [to, 1],
    [to + 0.01, 0],
  ])

/** The same words in scenes that follow each other are one text. */
const runs = pick => {
  const found = []

  scenes.forEach((scene, index) => {
    const words = pick(scene)
    const last = found.at(-1)

    if (words === null) {
      return
    }

    if (last?.words === words && last.to === scene.from) {
      last.to = scene.to
      last.isStill ||= index === STILL
    } else {
      found.push({ words, from: scene.from, to: scene.to, isStill: index === STILL })
    }
  })

  return found
}

const draw = (theme, layout) => {
  const color = THEMES[theme]
  const size = LAYOUTS[layout]
  const { width, side, inset, pad, head, line } = size
  const left = side + inset + pad
  const right = width - left
  const linesOf = ({ asks, next }) =>
    asks.reduce((sum, ask) => sum + (ask.state === 'working' && ask.steps.length > 0 ? 2 : 1), 0) +
    (next.length > 0 ? 1 : 0)
  const heightOf = scene => head + line * (linesOf(scene) - 1) + 15
  const most = Math.max(...scenes.map(heightOf))
  const top = side + 12
  const bottom = top + most
  const fieldTop = bottom + 8
  const height = fieldTop + size.field + side
  const startOf = scene => round(bottom - heightOf(scene))
  const still = scenes[STILL]

  const text = (words, { x, y, isEnd, kind = 'small', isStill = false }, inner = '') =>
    `<text class="${kind}" x="${x}" y="${round(y)}"${isEnd ? ' text-anchor="end"' : ''} opacity="${isStill ? 1 : 0}">${words}${inner}</text>`
  /** Moves with the frame, which grows upwards. */
  const follow = scenes.flatMap((scene, index) => {
    const start = startOf(scene)
    const before = index === 0 ? start : startOf(scenes[index - 1])

    return start === before
      ? [[scene.from, start]]
      : [
          [scene.from, before],
          [scene.from + 0.3, start, true],
        ]
  })
  const frame = follow.map(([second, start, moves]) => [
    second,
    round(bottom - start),
    moves,
  ])

  const timeOf = ask => {
    if (ask === undefined) {
      return null
    }

    if (ask.state === 'working') {
      return escaped(timeText(ask))
    }

    const { word, rest } = resultText(ask)

    return `<tspan class="done">${word}</tspan>${escaped(rest)}`
  }

  const lineOf = (scene, index) =>
    scene.asks.slice(0, index).reduce(
      (sum, ask) => sum + (ask.state === 'working' && ask.steps.length > 0 ? 2 : 1),
      0,
    )
  const secondAt = scenes
    .filter(({ asks }) => asks.length > 1)
    .map(scene => [scene.from, round(head + line * lineOf(scene, 1))])
  const secondMoves = secondAt.flatMap(([from, y], index) =>
    index === 0 || secondAt[index - 1][1] === y
      ? [[from, `0 ${y}`]]
      : [
          [from, `0 ${secondAt[index - 1][1]}`],
          [from + 0.3, `0 ${y}`, true],
        ],
  )
  const nextScene = scenes.find(({ next }) => next.length > 0)

  const planFrom = scenes.find(({ asks }) => asks[0].steps.length > 0).from
  const planTo = scenes.at(-1).from
  const gap = 4
  const part = (size.bar - gap * (STEPS.length - 1)) / STEPS.length
  const barY = round(head + line - size.small * 0.33 - 3)
  const beginOf = finished =>
    scenes.find(({ asks }) => asks[0].steps.length > 0 && asks[0].finished >= finished)?.from ?? planTo
  const parts = STEPS.map((_, index) => {
    const from = beginOf(index)
    const to = beginOf(index + 1)
    const beats = []

    // The part at work pulses once every 1.4 seconds, as in the box.
    for (let time = from, isLow = true; time < to - 0.35; time += 0.7, isLow = !isLow) {
      beats.push([round(time), isLow ? 0.3 : 1])
    }

    const x = round(left + index * (part + gap))
    const { finished } = still.asks[0]
    const [fill, opacity] =
      index < finished ? [BLUE, 1] : index === finished ? [BLUE, 0.7] : [GREY, 0.35]

    return `<rect x="${x}" y="${barY}" width="${round(part)}" height="6" rx="3" fill="${fill}" opacity="${opacity}">${over('opacity', [
      [from - 0.01, 0.35],
      ...beats,
      [to, 1],
      [planTo, 1],
      [planTo + 0.01, 0.35],
    ])}<animate attributeName="fill" dur="${LOOP}s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;${share(from)};${share(planTo + 0.01)}" values="${GREY};${BLUE};${GREY}"/></rect>`
  })

  const typed = (words, from, enter, id) => {
    const characters = words.length
    const full = words.length * size.title * 0.62
    const clip = Array.from({ length: characters + 1 }, (_, index) => [
      round(from + ((enter - 0.35 - from) * index) / characters),
      round((full * index) / characters),
    ])
    const y = round(fieldTop + size.field / 2 + size.title * 0.35)
    const times = [0, ...clip.map(([second]) => second), LOOP]
    const widths = [0, ...clip.map(([, value]) => value), round(full)]

    return `<clipPath id="tracker-${id}"><rect x="${side + 16}" y="${fieldTop}" width="0" height="${size.field}"><animate attributeName="width" dur="${LOOP}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${times.map(share).join(';')}" values="${widths.join(';')}"/></rect></clipPath><g clip-path="url(#tracker-${id})"><text class="typed" x="${side + 18}" y="${y}" opacity="0">${words}${over('opacity', [
      [from - 0.02, 0],
      [from - 0.01, 1],
      [enter, 1],
      [enter + 0.01, 0],
    ])}</text></g>`
  }

  const enterFirst = scenes[0].from
  const enterSecond = nextScene.from
  const typeFirst = 0.4
  const typeSecond = enterSecond - 1.35
  const fieldY = round(fieldTop + size.field / 2 + size.title * 0.35)
  const sendX = width - side - size.field / 2
  const sendY = fieldTop + size.field / 2

  const rows = [
    `<text class="title" x="${left}" y="${head}">${FIRST}</text>`,
    ...runs(({ asks }) => timeOf(asks[0])).map(({ words, from, to, isStill }) =>
      text(words, { x: right, y: head, isEnd: true, isStill }, seen(from, to)),
    ),
    `<g opacity="1">${over('opacity', [
      [planFrom, 0],
      [planFrom + 0.2, 1],
      [planTo, 1],
      [planTo + 0.01, 0],
    ])}${parts.join('')}</g>`,
    ...runs(({ asks }) =>
      asks[0].state === 'working' && asks[0].steps.length > 0
        ? stepText(asks[0], false)
        : null,
    ).map(({ words, from, to, isStill }) =>
      text(
        escaped(words),
        { x: left + size.bar + 12, y: head + line, isStill },
        seen(from, to),
      ),
    ),
    ...runs(({ next }) => (next.length > 0 ? `Next: ${next.join(' | ')}` : null)).map(
      ({ words, from, to }) =>
        text(escaped(words), { x: left, y: head + line * 2 }, seen(from, to)),
    ),
    `<g opacity="0" transform="translate(0 ${secondAt[0][1]})">${over('opacity', [
      [secondAt[0][0], 0],
      [secondAt[0][0] + 0.2, 1],
      [END, 1],
    ])}${over('transform', secondMoves, 'animateTransform', ' type="translate"')}<text class="title" x="${left}">${SECOND}</text>${runs(
      ({ asks }) => timeOf(asks[1]),
    )
      .map(({ words, from, to }) =>
        text(words, { x: right, y: 0, isEnd: true }, seen(from, to)),
      )
      .join('')}</g>`,
  ]

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="tracker-name tracker-about">
<title id="tracker-name">One ask from Enter to its answer</title>
<desc id="tracker-about">A box above the message field. It shows the ask, the time spent and the time left, a bar with one part per step and the step at work, then a second ask, and at the end both as done.</desc>
<style>text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif}.title{font-size:${size.title}px;font-weight:600;fill:${color.text}}.typed{font-size:${size.title}px;fill:${color.text}}.small{font-size:${size.small}px;fill:${color.dim};font-variant-numeric:tabular-nums}.done{fill:${color.done};font-weight:600}</style>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="14" fill="${color.window}" stroke="${color.edge}"/>
<g opacity="1">${over('opacity', [
    [scenes[0].from, 0],
    [scenes[0].from + 0.2, 1],
    [END, 1],
    [END + 0.4, 0],
  ])}
<rect x="${side + inset}" y="${startOf(still)}" width="${width - 2 * (side + inset)}" height="${heightOf(still)}" rx="12" fill="${color.field}" stroke="${color.edge}">${over('y', follow)}${over('height', frame)}</rect>
<g transform="translate(0 ${startOf(still)})">${over(
    'transform',
    follow.map(([second, start, moves]) => [second, `0 ${start}`, moves]),
    'animateTransform',
    ' type="translate"',
  )}
${rows.join('\n')}
</g>
</g>
<rect x="${side}" y="${fieldTop}" width="${width - 2 * side}" height="${size.field}" rx="14" fill="${color.field}" stroke="${color.edge}"/>
<text class="small" x="${side + 18}" y="${fieldY}" opacity="1">Type the next ask${over('opacity', [
    [typeFirst - 0.01, 1],
    [typeFirst, 0],
    [enterFirst, 0],
    [enterFirst + 0.2, 1],
    [typeSecond - 0.01, 1],
    [typeSecond, 0],
    [enterSecond, 0],
    [enterSecond + 0.2, 1],
  ])}</text>
${typed(FIRST, typeFirst, enterFirst, 'one')}
${typed(SECOND, typeSecond, enterSecond, 'two')}
<g transform="translate(${sendX} ${sendY})" fill="none" stroke="${color.dim}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M0 6V-6M-5 -1L0 -6L5 -1"/></g>
</svg>
`
}

for (const layout of Object.keys(LAYOUTS)) {
  for (const theme of Object.keys(THEMES)) {
    const name = `box-${theme}${layout === 'phone' ? '-phone' : ''}.svg`
    writeFileSync(new URL(name, import.meta.url), draw(theme, layout))
  }
}

for (const { asks, next, from } of scenes) {
  console.log(
    from,
    asks.map(ask =>
      ask.state === 'working'
        ? [ask.title, timeText(ask), stepText(ask, false)]
        : [ask.title, Object.values(resultText(ask)).join('')],
    ),
    next,
  )
}
