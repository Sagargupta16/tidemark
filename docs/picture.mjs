// Draws the pictures of the README: the box (box-*.svg), then where its range
// comes from (how-it-works-*.svg). The asks in them are made up; every word and
// number a row shows comes from the plugin's own code. Run it after a change to
// the wording, the times or the bar:
//
//   node docs/picture.mjs

import { deepEqual, ok } from 'node:assert/strict'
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
  sampleOf,
  started,
  submitted,
  ticked,
} = await import('../hooks/asks.ts')
const { sizeIn } = await import('../hooks/bar.ts')
const { fromGuess, fromPace, fromPast, PAST_MS, quantile } = await import(
  '../hooks/estimate.ts'
)
const { resultText, spentText, stepText, timeText } = await import(
  '../hooks/text.ts'
)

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

/** The time of day an ask ended, on a made-up clock that starts at 14:25. */
const clockOf = ({ endedAt }) =>
  `14:${25 + Math.floor((endedAt ?? 0) / 60_000)}`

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

/** The board at every fifth second, moved on as the plugin's clock does it. */
const boardsOf = (events, until, past) => {
  const boards = new Map()
  let board = EMPTY

  for (let second = 0; second <= until; second += 5) {
    const now = second * 1000
    board = ticked(events[second]?.(board, now) ?? board, now, past)
    boards.set(second, board)
  }

  return boards
}

const play = () => {
  const boards = boardsOf(EVENTS, 430, [])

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
const escaped = text =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** A second as its place in the loop, from 0 to 1. */
const shareOf = (second, loop) => Number((second / loop).toFixed(4))
const share = second => shareOf(second, LOOP)

/** One property over the whole loop. A point is [second, value, moves?]. */
const over = (name, points, tag = 'animate', extra = '', loop = LOOP) => {
  const all = [[0, points[0][1]], ...points, [loop, points.at(-1)[1]]]
  const times = all.map(([second]) => shareOf(second, loop))
  const eases = all
    .slice(1)
    .map(([, , moves]) => (moves ? '.22 1 .36 1' : '0 0 1 1'))

  return `<${tag} attributeName="${name}"${extra} dur="${loop}s" repeatCount="indefinite" calcMode="spline" keyTimes="${times.join(';')}" keySplines="${eases.join(';')}" values="${all.map(([, value]) => value).join(';')}"/>`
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

    const { word, rest } = resultText(ask, clockOf(ask), layout === 'phone')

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
        ? stepText(asks[0], null)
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
        ? [ask.title, timeText(ask), stepText(ask, null)]
        : [ask.title, Object.values(resultText(ask, clockOf(ask))).join('')],
    ),
    next,
  )
}

// ------------------------------------------------------------- how it works
// One more made-up ask, on a computer with eight made-up asks behind it. Each
// row is a moment: what happens, the range on one line of minutes, the words in
// the box.

const MINUTE = 60_000
const ASK = 'Add a search page'
const PLAN = ['Read the code', 'Build the index', 'Write the page', 'Run the tests']
const GUESS = 10
/** Minutes that Claude guessed for the asks before, and that they took. */
const BEFORE = [
  [5, 3],
  [12, 7],
  [3, 2],
  [8, 6],
  [15, 8],
  [6, 3],
  [20, 14],
  [4, 3],
].map(([guess, took], index) => ({
  startedAt: index + 1,
  ms: took * MINUTE,
  steps: PLAN.length,
  guessMs: guess * MINUTE,
  ticks: [],
}))

const moments = (() => {
  const boards = boardsOf(
    {
      0: (board, now) =>
        started(submitted(board, ASK, false, now, BEFORE), ASK, 'a', true, now, BEFORE),
      20: (board, now) => planned(board, { steps: PLAN, minutes: GUESS }, now, BEFORE),
      80: (board, now) => planned(board, { at: 2 }, now, BEFORE),
      170: (board, now) => planned(board, { at: 3 }, now, BEFORE),
      280: (board, now) => planned(board, { at: 4 }, now, BEFORE),
      370: (board, now) => completed(board, 'a', 'answer', now),
    },
    370,
    BEFORE,
  )

  return [5, 20, 170, 280, 370].map(second => boards.get(second).asks[0])
})()

/** The rows say what the range is made of. Here that is worked out again. */
const past = [...PAST_MS, ...BEFORE.map(({ ms }) => ms)].sort((a, b) => a - b)
const guessed = fromGuess(GUESS * MINUTE, BEFORE)
const mixed = ({ spentMs, finished, steps }) => {
  const pace = fromPace(spentMs, finished, steps.length)
  const part = finished / steps.length
  const mix = end => Math.max(spentMs, pace[end] ** part * guessed[end] ** (1 - part))

  return { low: mix('low'), high: mix('high') }
}
const PACE = moments.map(({ finished, steps }) => (finished / steps.length) * 100)

deepEqual(moments[0].expected, { low: quantile(past, 0.2), high: quantile(past, 0.8) })
deepEqual(moments[0].expected, fromPast(0, BEFORE))
deepEqual(moments[1].expected, guessed)
deepEqual(moments[2].expected, mixed(moments[2]))
deepEqual(moments[3].expected, mixed(moments[3]))
ok(
  moments.every(
    ({ expected: { low, high } }) =>
      low < moments[4].spentMs && moments[4].spentMs < high,
  ),
)

const kept = sampleOf(moments[4])
const ROWS = [
  [`You ask: ${ASK}`, 'middle 60% of the past asks that took longer'],
  [
    `Claude plans ${PLAN.length} steps, guesses ${GUESS} min`,
    'its guess, corrected by its earlier misses',
  ],
  ...[2, 3].map(index => [
    `Claude begins step ${moments[index].finished + 1}`,
    `guess ${100 - PACE[index]}%, pace of the finished steps ${PACE[index]}%`,
  ]),
  [
    'Claude answers',
    `kept for the next ask: ${spentText(kept.ms)}, guessed ${kept.guessMs / MINUTE}`,
  ],
]

const RANGE_LOOP = 15
/** When the finished picture goes, and when each row comes back. */
const CLEAR = 1
const BEATS = [1.7, 3.7, 6.1, 7.9, 9.7]
/** When the real end begins to rise through the ranges, and for how long. */
const RISE = 10.6
const RISEN = 1.5
const LONGEST = 20

const isLong = ms => ms > LONGEST * MINUTE
/** The whole story in words, also printed for the text beside the picture. */
const told = [
  ...ROWS.map(([what, source], index) => {
    const ask = moments[index]
    const words =
      ask.state === 'done' ? Object.values(resultText(ask, clockOf(ask))).join('') : timeText(ask)

    return `${what} (${source}). The box: ${words}.`
  }),
  `The real end lies inside every range. ${past.filter(isLong).length} of the ${past.length} past asks took longer than the ${LONGEST} minutes shown.`,
].join(' ')

const RANGE_LAYOUTS = {
  wide: {
    width: 880,
    text: 38,
    chart: { x: 326, width: 230, mid: 31 },
    box: { x: 588, y: 8, width: 264, height: 46 },
    head: 54,
    row: 62,
    foot: 44,
    lines: [27, 46],
    title: 14,
    small: 12.5,
    bar: 56,
  },
  phone: {
    width: 340,
    text: 20,
    chart: { x: 20, width: 300, mid: 53 },
    box: { x: 20, y: 68, width: 300, height: 27 },
    head: 54,
    row: 106,
    foot: 60,
    lines: [20, 37],
    title: 13,
    small: 11.5,
    bar: 56,
  },
}

const drawRange = (theme, layout) => {
  const color = THEMES[theme]
  const isPhone = layout === 'phone'
  const size = RANGE_LAYOUTS[layout]
  const { width, chart, box, head, row, small } = size
  const height = head + row * ROWS.length + size.foot
  const topOf = index => head + row * index
  const side = isPhone ? 14 : 28
  const thin = `stroke="${color.dim}" stroke-opacity=".3"`
  const at = ms => round(chart.x + (chart.width * ms) / (LONGEST * MINUTE))
  const loop = (name, points) => over(name, points, 'animate', '', RANGE_LOOP)
  const text = (words, x, y, kind, anchor = 'start') =>
    `<text class="${kind}" x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${words}</text>`
  /** There at rest, gone at the clear, back at its beat. */
  const enter = (from, content) =>
    `<g>${loop('opacity', [
      [CLEAR, 1],
      [CLEAR + 0.3, 0],
      [from, 0],
      [from + 0.3, 1],
    ])}${content}</g>`
  /** A property that is `value` at rest and comes from `first` at its beat. */
  const come = (name, first, value, from, takes = 0.7) =>
    loop(name, [
      [CLEAR + 0.3, value],
      [CLEAR + 0.31, first],
      [from, first],
      [from + takes, value, true],
    ])

  /** Where the end is expected; it comes from the range known before. */
  const rangeOf = ({ low, high }, mid, before, from) => {
    const [x, end, first, last] = [low, high, before.low, before.high].map(at)

    return `<rect x="${x}" y="${mid - 8}" width="${round(end - x)}" height="16" rx="4" fill="${BLUE}" fill-opacity=".24" stroke="${BLUE}">${
      x === first && end === last
        ? ''
        : come('x', first, x, from) +
          come('width', round(last - first), round(end - x), from)
    }</rect>`
  }
  const spentOf = (ms, mid, from) => {
    const wide = Math.max(4, round(at(ms) - chart.x))

    return `<rect x="${chart.x}" y="${mid - 3}" width="${wide}" height="6" rx="2" fill="${BLUE}">${come('width', 0, wide, from)}</rect>`
  }
  const tickOf = (x, mid) => `M${x} ${mid - 6}v12`
  const dashed = (x, end, mid) =>
    `<rect x="${x}" y="${mid - 8}" width="${round(end - x)}" height="16" rx="4" fill="none" stroke="${color.dim}" stroke-dasharray="3 3"/>`
  const diamond = (x, mid) =>
    `<path d="M${x} ${mid - 5}l5 5-5 5-5-5z" fill="${color.text}"/>`

  const charts = moments.map((ask, index) => {
    const mid = topOf(index) + chart.mid
    const beat = BEATS[index]
    const before = moments[index - 1]?.expected
    const spent = spentOf(ask.spentMs, mid, beat + 0.1)

    if (index === 0) {
      const ticks = past.filter(ms => !isLong(ms)).map(ms => tickOf(at(ms), mid))
      const all = { low: 0, high: LONGEST * MINUTE }

      return enter(
        beat,
        `<path d="${ticks.join('')}" stroke="${color.dim}"/>${rangeOf(ask.expected, mid, all, beat + 0.4)}${spent}`,
      )
    }

    if (index === 1) {
      // First as wide as a guess nobody has checked, then corrected.
      const raw = fromGuess(GUESS * MINUTE, [])

      return enter(
        beat,
        `${dashed(at(raw.low), at(raw.high), mid)}${rangeOf(ask.expected, mid, raw, beat + 0.8)}${diamond(at(GUESS * MINUTE), mid)}${spent}`,
      )
    }

    const range = ask.state === 'done' ? ask.firstExpected : ask.expected

    return enter(
      beat,
      rangeOf(range, mid, ask.state === 'done' ? range : before, beat + 0.2) + spent,
    )
  })

  const boxes = moments.map((ask, index) => {
    const top = topOf(index) + box.y
    const left = box.x + 12
    const step = stepText(ask, null)
    const isDone = ask.state === 'done'
    const { word, rest } = resultText(ask, clockOf(ask))
    const time = isDone
      ? `<tspan class="done">${word}</tspan>${escaped(rest)}`
      : escaped(timeText(ask))
    const base = top + box.height / 2 + small * 0.35
    const frame = `<rect x="${box.x}" y="${top}" width="${box.width}" height="${box.height}" rx="8" fill="${color.field}" ${thin}/>`

    if (isDone || step === null) {
      return enter(BEATS[index] + 0.5, frame + text(time, left, base, 'small'))
    }

    const gap = 3
    const part = (size.bar - gap * (PLAN.length - 1)) / PLAN.length
    const barAt = isPhone ? base : top + 36
    const parts = PLAN.map((_, place) => {
      const isAhead = place > ask.finished

      return `<rect x="${round(left + place * (part + gap))}" y="${round(barAt - small * 0.33 - 3)}" width="${round(part)}" height="6" rx="3" fill="${isAhead ? GREY : BLUE}" opacity="${isAhead ? 0.35 : place === ask.finished ? 0.45 : 1}"/>`
    })
    const words = left + size.bar + 10

    return enter(
      BEATS[index] + 0.5,
      frame +
        parts.join('') +
        (isPhone
          ? text(time, words, base, 'small')
          : text(time, left, top + 19, 'small') +
            text(escaped(step), words, top + 36, 'small')),
    )
  })

  // The real end rises from the last row to the past asks in the first.
  const end = at(kept.ms) + 1
  const pieces = moments.map((_, index) => {
    const mid = topOf(index) + chart.mid
    const [low, high] = isPhone
      ? [mid + 11, mid - 11]
      : [
          index === moments.length - 1 ? mid + 11 : topOf(index + 1),
          index === 0 ? mid - 11 : topOf(index),
        ]
    const takes = RISEN / moments.length
    const from = RISE + takes * (moments.length - 1 - index)

    return enter(
      from,
      `<path d="M${end} ${low}V${high}" stroke="${color.done}" stroke-width="2" pathLength="1" stroke-dasharray="1 1">${loop(
        'stroke-dashoffset',
        [
          [CLEAR + 0.3, 0],
          [CLEAR + 0.31, 1],
          [from, 1],
          [from + takes, 0],
        ],
      )}</path>`,
    )
  })

  const spot = index => topOf(index) + 2
  const highlight = `<rect x="${side - 6}" y="${spot(ROWS.length - 1)}" width="${width - 2 * side + 12}" height="${row - 4}" rx="8" fill="${BLUE}" fill-opacity=".1" stroke="${BLUE}" stroke-width="1.5">${loop(
    'opacity',
    [
      [CLEAR, 1],
      [CLEAR + 0.3, 0],
      [BEATS[0] - 0.3, 0],
      [BEATS[0], 1],
    ],
  )}${loop('y', [
    [CLEAR + 0.3, spot(ROWS.length - 1)],
    [CLEAR + 0.31, spot(0)],
    ...BEATS.slice(1).flatMap((beat, index) => [
      [beat - 0.5, spot(index)],
      [beat, spot(index + 1), true],
    ]),
  ])}</rect>`

  const minutes = [0, 5, 10, 15, 20]
  const lines = minutes.map(minute => {
    const x = at(minute * MINUTE)

    return isPhone
      ? moments.map((_, index) => `M${x} ${topOf(index) + chart.mid - 9}v18`).join('')
      : `M${x} ${head}V${topOf(ROWS.length)}`
  })
  const rules = [...ROWS.keys(), ROWS.length].map(
    index => `M${side} ${topOf(index)}H${width - side}`,
  )
  const labels = minutes.map(minute => {
    const isLast = minute === LONGEST
    // The first and the last one stay inside the narrow picture.
    const anchor =
      !isPhone || (minute > 0 && !isLast) ? 'middle' : isLast ? 'end' : 'start'

    return text(
      isLast ? `${minute} min` : minute,
      at(minute * MINUTE),
      head - 9,
      'small',
      anchor,
    )
  })

  const legend = [
    [
      x => `<rect x="${x}" y="-7" width="18" height="6" rx="2" fill="${BLUE}"/>`,
      'time spent',
    ],
    [
      x =>
        `<rect x="${x}" y="-11" width="18" height="13" rx="4" fill="${BLUE}" fill-opacity=".24" stroke="${BLUE}"/>`,
      'expected end',
    ],
    [
      x => `<path d="M${x + 5} -10v12m4-12v12m5-12v12" stroke="${color.dim}"/>`,
      'past asks',
    ],
    [
      x =>
        `<rect x="${x}" y="-11" width="18" height="13" rx="4" fill="none" stroke="${color.dim}" stroke-dasharray="3 3"/>`,
      'guess before its correction',
    ],
    [
      x => `<path d="M${x + 9} -11v13" stroke="${color.done}" stroke-width="2"/>`,
      'real end',
    ],
  ]
  const places = isPhone
    ? [
        [20, 0],
        [116, 0],
        [226, 0],
        [20, 20],
        [226, 20],
      ]
    : [
        [120, 0],
        [230, 0],
        [356, 0],
        [464, 0],
        [678, 0],
      ]
  const footer = legend
    .map(([swatch, words], index) => {
      const [x, down] = places[index]

      return `<g transform="translate(0 ${topOf(ROWS.length) + 27 + down})">${swatch(x)}${text(words, x + 25, 0, 'small')}</g>`
    })
    .join('\n')

  const heads = isPhone
    ? text('Where the time left comes from', size.text, 24, 'title')
    : text('What happens', size.text, head - 9, 'title') +
      text('What the box shows', box.x, head - 9, 'title')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="range-name range-about">
<title id="range-name">Where the time left comes from</title>
<desc id="range-about">${escaped(told)}</desc>
<style>text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif}.title{font-size:${size.title}px;font-weight:600;fill:${color.text}}.small{font-size:${small}px;fill:${color.dim};font-variant-numeric:tabular-nums}.done{fill:${color.done};font-weight:600}</style>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="14" fill="${color.window}" stroke="${color.edge}"/>
<path d="${rules.join('')}" ${thin}/>
<path d="${lines.join('')}" ${thin}/>
${heads}${labels.join('')}
${highlight}
${ROWS.map(([what, source], index) => text(escaped(what), size.text, topOf(index) + size.lines[0], 'title') + text(escaped(source), size.text, topOf(index) + size.lines[1], 'small')).join('\n')}
${charts.join('\n')}
${boxes.join('\n')}
${pieces.join('\n')}
${footer}
</svg>
`
}

for (const layout of Object.keys(RANGE_LAYOUTS)) {
  for (const theme of Object.keys(THEMES)) {
    const name = `how-it-works-${theme}${layout === 'phone' ? '-phone' : ''}.svg`
    writeFileSync(new URL(name, import.meta.url), drawRange(theme, layout))
  }
}

console.log(told)
