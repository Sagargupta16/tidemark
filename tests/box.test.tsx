import { describe, expect, mock, test } from 'claude-code/testing'

const TOOL = 'mcp__tidemark__steps'
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const BAND = {
  plugin: 'tidemark',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const SEC = 1000
const T0 = 1_800_000_000_000

const sampleAt = (startedAt: number) => ({
  startedAt,
  ms: 60 * SEC,
  steps: 0,
  guessMs: null,
  ticks: [],
})

/** Stands for the engine beneath the plugin and answers what it asks for. */
const engine = (
  on: any,
  entrypoint = 'claude-desktop-3p',
  { parent, surfaces = [] }: { parent?: string; surfaces?: string[] } = {},
) => {
  const seen = {
    tools: [] as string[],
    context: [] as string[],
    /** The last prompt as the engine beneath got it. */
    prompt: undefined as any,
    kept: undefined as any,
    writes: 0,
    /** Times that another session writes between a read and a write. */
    rivals: 0,
    /** The store's file is damaged or locked. */
    isBroken: false,
    /** What the engine says about the context; null makes the call fail. */
    filled: { window: 1000 } as any,
    /** Tokens at which the context is compacted; none when that is off. */
    threshold: undefined as number | undefined,
    /** Runs while the engine counts the context. */
    onCount: () => {},
    breakdowns: 0,
  }
  const clock = mock.clock(on, { now: T0 })
  const agents: {
    id: string
    label?: string
    model?: string
    startTime: number
    status: string
    taskStatus: string
  }[] = []

  mock.env(on, {
    CLAUDE_CODE_ENTRYPOINT: entrypoint,
    ...(parent === undefined ? {} : { CLAUDECODE: parent }),
  })
  on('session.surfaces', () => ({ value: surfaces }))
  on('session.usage', (_: any, e: any) => {
    if (seen.filled === null) {
      throw new Error('no usage')
    }

    if (e.breakdown === undefined) {
      return { value: { startedAt: T0, rateLimits: [], context: seen.filled } }
    }

    seen.breakdowns += 1
    seen.onCount()
    const breakdown = { rawMaxTokens: 600, autoCompactThreshold: seen.threshold }

    return { value: { startedAt: T0, rateLimits: [], context: { ...seen.filled, breakdown } } }
  })
  on('store.get', (_: any, e: any) => {
    if (seen.isBroken) {
      throw new Error('store file is unreadable')
    }

    const read = { value: seen.kept, version: seen.writes }

    if (e.isVersioned && seen.rivals > 0) {
      seen.rivals -= 1
      seen.kept = [...(seen.kept ?? []), sampleAt(seen.rivals)]
      seen.writes += 1
    }

    return read
  })
  on('store.set', (_: any, e: any) => {
    const isSet = e.ifVersion === undefined || e.ifVersion === seen.writes

    if (isSet) {
      seen.kept = e.value
      seen.writes += 1
    }

    return { value: { isSet, version: seen.writes } }
  })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.attach', (_: any, e: any) => ({ clientId: e.clientId }))
  on('tool.register', (_: any, e: any) => {
    seen.tools.push(e.name)

    return { value: undefined }
  })
  on('agent.list', () => ({ value: agents }))
  on('prompt.submit', (_: any, e: any) => {
    seen.prompt = e
    seen.context.push(...(e.context ?? []))

    return e.text === 'refuse me' ? { drop: 'no' } : { text: e.text }
  })
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('tool.offer', () => ({ isOffered: true }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  return { seen, clock, agents }
}

const open = ($: any) =>
  $.session.start({ cwd: '/', surface: null, isInteractive: false })

const ask = async ($: any, text: string, turnId?: string, more: object = {}) => {
  await $.prompt.submit({
    text,
    wait: false,
    origin: { kind: 'composer' },
    ...(turnId === undefined ? {} : { turnId }),
    ...more,
  })
}

const begin = ($: any, text: string, turnId: string) =>
  $.turn.start({ text, turnId })

const end = ($: any, turnId: string, reason = 'answer') =>
  $.turn.complete({ turnId, reason, answer: 'ok', durationMs: 1, isAborted: reason === 'aborted' })

const texts = async (ui: any) => {
  const drawn = JSON.stringify(await ui.drawn())

  return drawn
}

describe('the row', () => {
  test('shows a new ask with its expected time on every surface', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'fix the login bug')
    await begin($, 'fix the login bug', 't1')

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })

      expect(await ui.find({ type: 'Text', text: /fix the login bug/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^0 s, up to 15 min left$/ })).toBeDefined()
      expect(await texts(ui)).not.toContain('Step')
      await ui.unmount()
    }
  })

  test('follows the steps and the clock', async ($, on) => {
    const { clock } = engine(on)
    await open($)
    await ask($, 'build it')
    await begin($, 'build it', 't1')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write', 'Check'], minutes: 6 })
    await clock.advance(120 * SEC)
    await $.tool.call({ tool: TOOL, at: 2 })

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })
      const bar = surface === 'terminal' ? '\u2501' : '1 of 3 steps finished'

      expect(await ui.find({ type: 'Text', text: /^Step 2 of 3: Write$/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^2 min, up to \d+ min left$/ })).toBeDefined()
      expect(await texts(ui)).toContain(bar)
      await ui.unmount()
    }
  })

  test('stays after the answer with the time it really took', async ($, on) => {
    const { clock } = engine(on)
    await open($)
    await ask($, 'build it')
    await begin($, 'build it', 't1')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write'], minutes: 4 })
    await clock.advance(60 * SEC)
    await $.tool.call({ tool: TOOL, at: 2 })
    await clock.advance(120 * SEC)
    await end($, 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

    expect(await texts(ui)).toContain(' in 3 min, guessed 2 to 8 min')
    expect(await texts(ui)).not.toContain('Step 2')
    await ui.unmount()
  })

  test('says that it waits for the person', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'build it')
    await begin($, 'build it', 't1')
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(await ui.find({ type: 'Text', text: /^Waiting for your permission$/ })).toBeDefined()
    await ui.unmount()
  })

  test('warns on one row when the context is nearly full', async ($, on) => {
    const { seen, clock } = engine(on)
    // The window has room for more, and the context is compacted before.
    seen.filled = { window: 1000, tokens: 300 }
    seen.threshold = 400
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    const warnings = async () => {
      const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
      const found = (await texts(ui)).match(/context \d+% full/g) ?? []
      await ui.unmount()

      return found
    }

    await clock.advance(5 * SEC)
    expect(await warnings()).toEqual([])

    seen.filled = { window: 1000, tokens: 336 }
    await ask($, 'second', 't1')
    await $.tool.call({ tool: TOOL, ask: 2, steps: ['Read', 'Write'] })
    await clock.advance(10 * SEC)
    expect(await warnings()).toEqual(['context 84% full'])
    expect(seen.breakdowns).toBe(1)

    // Compacted: no response of the new window has come yet.
    seen.filled = { window: 1000 }
    await clock.advance(5 * SEC)
    expect(await warnings()).toEqual([])

    // Full at the answer. What the next turn finds can be another context.
    seen.filled = { window: 1000, tokens: 336 }
    await clock.advance(5 * SEC)
    expect(await warnings()).toEqual(['context 84% full'])
    await end($, 't1')
    await ask($, 'third')
    await begin($, 'third', 't2')
    expect(await warnings()).toEqual([])

    // Compaction was switched off between the two: then the window counts.
    seen.threshold = undefined
    seen.filled = { window: 1000, tokens: 540 }
    await clock.advance(5 * SEC)
    expect(await warnings()).toEqual(['context 90% full'])

    seen.filled = null
    await clock.advance(5 * SEC)
    expect(await warnings()).toEqual([])
  })

  test('says less where it would push the ask away', async ($, on) => {
    const { seen, clock } = engine(on)
    seen.filled = { window: 1000, tokens: 540 }
    await open($)
    await ask($, 'build it')
    await begin($, 'build it', 't1')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write', 'Check'], at: 3, minutes: 4 })
    await clock.advance(60 * SEC)
    const drawnAt = async (bodyColumns: number) => {
      const props = { ...BAND.props, bodyColumns }
      const ui = await $.ui.mount({ ...BAND, props, surface: 'terminal' })
      const drawn = await texts(ui)
      await ui.unmount()

      return drawn
    }

    expect(await drawnAt(100)).toContain(' left')
    expect(await drawnAt(62)).toContain('context 90% full')
    expect(await drawnAt(62)).not.toContain(' left')

    await end($, 't1')
    expect(await drawnAt(100)).toContain(' in 1 min, guessed')
    expect(await drawnAt(62)).toContain(' in 1 min')
    expect(await drawnAt(62)).not.toContain('guessed')

    await begin($, 'plan it', 't2')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write', 'Check'] })
    await end($, 't2')
    expect(await drawnAt(100)).toContain(', step 1 of 3, after 0 s')
    expect(await drawnAt(62)).toContain(', after 0 s')
    expect(await drawnAt(62)).not.toContain('step 1 of 3')
  })

  test('sees an agent that goes on while the context is counted', async ($, on) => {
    const { seen, clock, agents } = engine(on)
    seen.filled = { window: 1000, tokens: 10 }
    await open($)
    await ask($, 'review all')
    await begin($, 'review all', 't1')
    agents.push({ id: 'a1', startTime: T0, status: 'running', taskStatus: 'running' })
    await end($, 't1')
    Object.assign(agents[0]!, { status: 'completed', taskStatus: 'completed' })
    seen.onCount = () =>
      Object.assign(agents[0]!, { status: 'running', taskStatus: 'running' })
    await clock.advance(5 * SEC)

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(seen.breakdowns).toBe(1)
    expect(await texts(ui)).toContain('Answered, agents still at work')
    await ui.unmount()
  })

  test('puts the agents below the step, each on a line', async ($, on) => {
    const { clock, agents } = engine(on)
    await open($)
    await ask($, 'review all')
    await begin($, 'review all', 't1')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write'], minutes: 4 })
    agents.push(
      ...['Read the routes', 'Check\nthe tests'].map((label, index) => ({
        id: `a${index}`,
        label,
        model: 'us.anthropic.claude-haiku-5-5',
        startTime: T0 + SEC,
        status: 'running',
        taskStatus: 'running',
      })),
    )
    await clock.advance(5 * SEC)

    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...BAND, surface })

      expect(await ui.find({ type: 'Text', text: /^Step 1 of 2: Read$/ })).toBeDefined()
      expect(
        await ui.find({
          type: 'Text',
          text: /^2 agents at work$/,
        }),
      ).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^Read the routes$/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^Check the tests$/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^haiku, 4 s$/ })).toBeDefined()
      await ui.unmount()
    }

    await $.session.state({ status: 'waiting', waitingFor: 'worker request' })
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    const drawn = await texts(ui)
    expect(drawn).toContain('Waiting for your permission for an agent at step 1 of 2: Read')
    expect(drawn).toContain('2 agents at work')
    await ui.unmount()
  })

  test('shows as many agents as there is room for', async ($, on) => {
    const { clock, agents } = engine(on)
    await open($)
    const work = (from: number, to: number) => {
      for (let index = from; index <= to; index += 1) {
        agents.push({
          id: `a${index}`,
          label: `Page ${index}`,
          model: 'claude-haiku-5-5',
          startTime: clock.now(),
          status: 'running',
          taskStatus: 'running',
        })
      }
    }
    const shown = async (surface: string, maxRows = 20) => {
      const props = { ...BAND.props, maxRows }
      const ui = await $.ui.mount({ ...BAND, props, surface } as any)
      const drawn = await texts(ui)
      await ui.unmount()

      return drawn.match(/"(Page \d|and \d more|\d agents? at work[^"]*)"/g)
    }

    await ask($, 'first')
    await begin($, 'first', 't1')
    await $.tool.call({ tool: TOOL, steps: ['Read', 'Write'] })
    work(1, 1)
    await clock.advance(5 * SEC)
    expect(await shown('terminal')).toEqual(['"1 agent at work: Page 1 (haiku, 5 s)"'])

    work(2, 4)
    await clock.advance(5 * SEC)
    const four = ['"4 agents at work"', '"Page 1"', '"Page 2"', '"Page 3"', '"Page 4"']
    expect(await shown('desktop')).toEqual(four)

    work(5, 7)
    await clock.advance(5 * SEC)
    const seven = ['"7 agents at work"', ...four.slice(1), '"and 3 more"']
    expect(await shown('desktop')).toEqual(seven)
    expect(await shown('terminal', 10)).toEqual(seven)
    expect(await shown('terminal', 9)).toEqual([...seven.slice(0, 4), '"and 4 more"'])
    // Too short a window for a list: one line, as for one agent.
    expect((await shown('terminal', 7))?.length).toBe(1)
    // An app says its height in other terms, so it is not asked.
    expect(await shown('desktop', 1)).toEqual(seven)

    // A second ask with agents: both share the lines.
    await ask($, 'second', 't1')
    await $.tool.call({ tool: TOOL, ask: 2, steps: ['Read', 'Write'] })
    work(8, 9)
    await clock.advance(5 * SEC)
    expect(await shown('desktop')).toEqual([
      '"7 agents at work"',
      '"Page 1"',
      '"Page 2"',
      '"and 5 more"',
      '"2 agents at work"',
      '"Page 8"',
      '"Page 9"',
    ])
  })

  test('keeps an ask open while its agents work', async ($, on) => {
    const { clock, agents } = engine(on)
    await open($)
    await ask($, 'review all')
    await begin($, 'review all', 't1')
    await clock.advance(10 * SEC)
    agents.push({
      id: 'a1',
      startTime: T0 + 8 * SEC,
      status: 'running',
      taskStatus: 'running',
    })
    await end($, 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const isAtWork = async () =>
      (await ui.find({ type: 'Text', text: /^Answered, agents still at work$/ })) !== undefined
    expect(await isAtWork()).toBe(true)

    // It has reported, and a server it started still runs.
    Object.assign(agents[0]!, { status: 'waiting', taskStatus: 'completed' })
    await clock.advance(5 * SEC)
    expect(await ui.find({ type: 'Text', text: /^Done/ })).toBeDefined()

    Object.assign(agents[0]!, { status: 'running', taskStatus: 'running' })
    await $.turn.start({ text: 'go on', turnId: 'x1', agentId: 'a1' } as any)
    expect(await isAtWork()).toBe(true)

    Object.assign(agents[0]!, { status: 'completed', taskStatus: 'completed' })
    await clock.advance(5 * SEC)
    expect(await ui.find({ type: 'Text', text: /^Done/ })).toBeDefined()
    await ui.unmount()
  })

  test('names the asks that wait in line', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await ask($, 'second', 't1')
    await ask($, 'third', 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

    expect(await ui.find({ type: 'Text', text: /^Next: second \| third$/ })).toBeDefined()
    await ui.unmount()
  })

  test('takes up an ask typed mid-work once the model has it', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await ask($, 'second', 't1')
    const deliver = (kind: string) =>
      $.session.append({
        door: 'delivery',
        origin: { kind },
        message: {
          type: 'attachment',
          name: 'queued_command',
          content: [
            {
              type: 'text',
              text: '<system-reminder>\nThe user sent a new message while you were working:\nsecond\n\nThis is how\n</system-reminder>',
            },
          ],
        },
      } as any)
    const isWaiting = async () => {
      const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
      const found = await ui.find({ type: 'Text', text: /^Next: second$/ })
      await ui.unmount()

      return found !== undefined
    }

    await deliver('task-notification')
    expect(await isWaiting()).toBe(true)

    await deliver('composer')
    expect(await isWaiting()).toBe(false)

    // One answer closed both, so both keep their row.
    await end($, 't1')
    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: /^first$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^second$/ })).toBeDefined()
    await ui.unmount()
  })

  test('opens and closes the list of earlier asks', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await end($, 't1')
    await ask($, 'second')
    await begin($, 'second', 't2')

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ type: 'Text', text: /1\. first/ })).toBeUndefined()

    await ui.press({ key: 'list' })
    expect(await ui.find({ type: 'Text', text: /^1\. first$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Done at \d\d:\d\d in 0 s$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /2\. second/ })).toBeUndefined()

    await ui.press({ key: 'list' })
    expect(await ui.find({ type: 'Text', text: /1\. first/ })).toBeUndefined()
    await ui.unmount()
  })

  test('is drawn for a prompt that holds control characters', async ($, on) => {
    engine(on)
    const text = 'fix \u0007this \u001b[31mred\u001b[0m line'
    await open($)
    await ask($, text)
    await begin($, text, 't1')
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(await ui.find({ type: 'Text', text: /fix this/ })).toBeDefined()
    await ui.unmount()
  })

  test('leaves the place to a survey, an agent and an empty session', async ($, on) => {
    engine(on)
    await open($)

    const empty = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await empty.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
    await empty.unmount()

    await ask($, 'first')
    await begin($, 'first', 't1')

    for (const props of [{ hasSurvey: true }, { view: { agentId: 'a1' } }]) {
      const ui = await $.ui.mount({
        ...BAND,
        surface: 'desktop',
        props: { ...BAND.props, ...props },
      } as any)

      expect(await ui.find({ type: 'Text', text: /first/ })).toBeUndefined()
      await ui.unmount()
    }
  })
})

describe('the prompt', () => {
  test('reaches the model with its number and nothing changed', async ($, on) => {
    const { seen } = engine(on)
    const attachments = [{ type: 'file', name: 'log.txt' }]
    const text = '  fix it,\n<b>all</b> of it \n'
    await open($)
    await ask($, text, undefined, { attachments, context: ['from a hook'] })

    const { context, ...rest } = seen.prompt

    expect(rest).toMatchObject({
      text,
      attachments,
      origin: { kind: 'composer' },
    })
    expect(context.length).toBe(2)
    expect(context[0]).toBe('from a hook')
    expect(context[1]).toContain('this prompt is ask 1')
  })

  test('is told apart by when the model will read it', async ($, on) => {
    const { seen } = engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await ask($, 'in blue', 't1')

    expect(seen.context[0]).toContain('this prompt is ask 1. If it needs')
    expect(seen.context[1]).toContain('ask 2, sent while you work')
  })

  test('gets its number and row with a note of the app in front', async ($, on) => {
    const { seen } = engine(on)
    const text =
      '<system-reminder>\nTwo linked sessions are running.\n</system-reminder>\nsort the list'
    await open($)
    await ask($, text)
    await begin($, text, 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(seen.context[0]).toContain('this prompt is ask 1')
    expect(await ui.find({ type: 'Text', text: /^sort the list$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /linked sessions/ })).toBeUndefined()
    await ui.unmount()
  })

  test('of a program gets no number', async ($, on) => {
    const { seen } = engine(on)
    await open($)
    await $.prompt.submit({ text: 'report', wait: false, origin: { kind: 'peer' } } as any)
    await begin($, 'report', 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(seen.context).toEqual([])
    expect(await ui.find({ type: 'Text', text: /report/ })).toBeUndefined()
    await ui.unmount()
  })

  test('of a program gets no row either when another one waits', async ($, on) => {
    engine(on)
    await open($)

    for (const text of ['report', 'another']) {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'scheduled-trigger' } } as any)
    }

    await begin($, 'report', 't1')
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(await ui.find({ type: 'Text', text: /report/ })).toBeUndefined()
    await ui.unmount()
  })

  test('that was refused leaves no row', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await ask($, 'second', 't1')
    await ask($, 'refuse me', 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(await ui.find({ type: 'Text', text: /^Next: second$/ })).toBeDefined()
    await ui.unmount()
  })
})

describe('the steps tool', () => {
  test('is offered to the main conversation and not to agents', async ($, on) => {
    const { seen } = engine(on)
    await open($)

    expect(seen.tools).toEqual(['steps'])
    expect((await $.tool.offer({ tool: TOOL } as any)).isOffered).toBe(true)
    expect(
      (await $.tool.offer({ tool: TOOL, agentId: 'a1' } as any)).isOffered,
    ).toBe(false)
  })

  test('answers in a few words', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'build it')
    await begin($, 'build it', 't1')

    const early = await $.tool.call({ tool: TOOL, at: 2 })
    const plan = await $.tool.call({ tool: TOOL, steps: ['a', 'b'], minutes: 2 })

    const last = await $.tool.call({ tool: TOOL, at: 2 })
    await end($, 't1')
    const late = await $.tool.call({ tool: TOOL, at: 2 })

    expect(early.result).toBe('Ask 1 has no steps yet: send steps.')
    expect(plan.result).toBe(
      'Ask 1 is at step 1 of 2. When you begin step 2, send at: 2 beside that call.',
    )
    expect(last.result).toBe(
      'Ask 1 is at its last step. Your answer ends it.',
    )
    expect(late.result).toBe('No ask is open, so nothing is shown. Carry on.')
  })

  test('names the ask in its answer when several are open', async ($, on) => {
    engine(on)
    await open($)
    await ask($, 'first')
    await begin($, 'first', 't1')
    await $.tool.call({ tool: TOOL, steps: ['a', 'b', 'c'], minutes: 2 })
    await ask($, 'second', 't1')
    const second = await $.tool.call({ tool: TOOL, ask: 2, steps: ['x', 'y'] })
    const first = await $.tool.call({ tool: TOOL, ask: 1, at: 2 })
    const wrong = await $.tool.call({ tool: TOOL, ask: 9, at: 2 })

    expect(second.result).toBe(
      'Ask 2 is at step 1 of 2. When you begin step 2, send ask: 2, at: 2 beside that call.',
    )
    expect(first.result).toBe(
      'Ask 1 is at step 2 of 3. When you begin step 3, send ask: 1, at: 3 beside that call.',
    )
    expect(wrong.result).toBe('There is no ask 9, so nothing moved. Open: 1, 2.')
  })

  test('says that no ask is open in a turn of a program', async ($, on) => {
    engine(on)
    await open($)
    await $.prompt.submit({ text: 'report', wait: false, origin: { kind: 'scheduled-trigger' } } as any)
    await begin($, 'report', 't1')
    await ask($, 'second', 't1')
    const { result } = await $.tool.call({ tool: TOOL, steps: ['a', 'b'] })

    expect(result).toBe('No ask is open, so nothing is shown. Carry on.')
  })

  test('has no row of its own in the conversation', async ($, on) => {
    engine(on)
    const row = {
      plugin: 'tidemark',
      component: 'ToolUse',
      requestId: 'c1',
      surface: 'desktop',
      props: {
        tool_use_id: 'c1',
        tool: TOOL,
        input: {},
        isRunning: false,
        isErrored: false,
        isInterrupted: false,
      },
    }
    const isLeft = async (props: object) => {
      const ui = await $.ui.mount({
        ...row,
        props: { ...row.props, ...props },
      } as any)
      const found = await ui.find({ type: 'Text', text: /engine/ })
      await ui.unmount()

      return found !== undefined
    }

    expect(await isLeft({})).toBe(false)
    expect(await isLeft({ isExpanded: true })).toBe(true)
    expect(await isLeft({ tool: 'Bash' })).toBe(true)
  })
})

describe('what is kept for the next guess', () => {
  const oneAsk = async ($: any, clock: any, reason = 'answer') => {
    await open($)
    await ask($, 'secret plan')
    await begin($, 'secret plan', 't1')
    await $.tool.call({ tool: TOOL, steps: ['hidden step', 'b'], minutes: 3 })
    await clock.advance(60 * SEC)
    await $.tool.call({ tool: TOOL, at: 2 })
    await clock.advance(30 * SEC)
    await end($, 't1', reason)
  }

  test('is numbers only', async ($, on) => {
    const { seen, clock } = engine(on)
    await oneAsk($, clock)

    expect(seen.kept).toEqual([
      {
        startedAt: T0,
        ms: 90 * SEC,
        steps: 2,
        guessMs: 180 * SEC,
        ticks: [60 * SEC],
      },
    ])
  })

  test('leaves out an ask that was stopped', async ($, on) => {
    const { seen, clock } = engine(on)
    await oneAsk($, clock, 'aborted')

    expect(seen.kept).toBeUndefined()
  })

  test('is written again when another session was faster', async ($, on) => {
    const { seen, clock } = engine(on)
    seen.rivals = 2
    await oneAsk($, clock)

    // What the others wrote is still there, and this ask beside it.
    expect(seen.kept.map(({ startedAt }: any) => startedAt)).toEqual([1, 0, T0])
  })

  test('counts an ask that was carried on once', async ($, on) => {
    const { seen, clock } = engine(on)
    await oneAsk($, clock)
    await begin($, '', 't2')
    await clock.advance(30 * SEC)
    await end($, 't2')

    expect(seen.kept.length).toBe(1)
    expect(seen.kept[0].ms).toBe(120 * SEC)
  })

  test('is lost without harm when the store cannot be read', async ($, on) => {
    const { seen, clock } = engine(on)
    seen.isBroken = true
    await oneAsk($, clock)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

    expect(await ui.find({ type: 'Text', text: /secret plan/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Done$/ })).toBeDefined()
    expect(seen.kept).toBeUndefined()
    await ui.unmount()
  })

  test('survives a store that holds something else', async ($, on) => {
    const { seen, clock } = engine(on)
    seen.kept = { old: true }
    await oneAsk($, clock)

    expect(seen.kept.length).toBe(1)
  })
})

describe('a script that runs Claude', () => {
  test('gets no tool when another Claude session started it', async ($, on) => {
    // It carries that session's entrypoint, so only the parent gives it away.
    const { seen } = engine(on, 'claude-desktop-3p', { parent: '1' })
    await open($)

    expect(seen.tools).toEqual([])
  })

  test('is not a terminal that was opened from a session', async ($, on) => {
    const { seen } = engine(on, 'cli', { parent: '1', surfaces: ['terminal'] })
    await open($)

    expect(seen.tools).toEqual(['steps'])
  })

  test('is one no longer when an app joins it', async ($, on) => {
    const { seen } = engine(on, 'sdk-ts')
    const join = () =>
      $.session.attach({ surface: 'desktop', clientId: 'desktop:default' } as any)
    await open($)
    expect(seen.tools).toEqual([])

    await join()
    await join()
    await ask($, 'fix it')

    expect(seen.tools).toEqual(['steps'])
    expect(seen.context.length).toBe(1)
  })

  test('gets no tool, no note and no row', async ($, on) => {
    const { seen } = engine(on, 'sdk-cli')
    await open($)
    await ask($, 'fix it')
    await begin($, 'fix it', 't1')

    const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

    expect(seen.tools).toEqual([])
    expect(seen.context).toEqual([])
    expect(await ui.find({ type: 'Text', text: /^engine$/ })).toBeDefined()
    await ui.unmount()
  })
})
