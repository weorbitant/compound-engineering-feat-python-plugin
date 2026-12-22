import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

const ROOT = '/repo'
const PLAN = 'docs/superpowers/plans/2026-11-05-refunds.md'
const OLDER = 'docs/superpowers/plans/2026-11-04-older.md'

const PANE = {
  plugin: 'services-pane',
  component: 'Pane',
  requestId: 'services-pane',
  props: {
    title: 'Services',
    isFocused: false,
    bodyColumns: 80,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const rootPlan = (services: Record<string, string[]>): string =>
  [
    '---',
    'services:',
    ...Object.entries(services).flatMap(([name, deps]) =>
      deps.length === 0
        ? [`  ${name}:`, '    depends_on: []']
        : [`  ${name}:`, '    depends_on:', ...deps.map(d => `      - service: ${d}`)],
    ),
    'status: active',
    '---',
    '# Plan',
  ].join('\n')

const servicePlan = (service: string, status: 'active' | 'completed', tasks: number): string =>
  [
    '---',
    `status: ${status}`,
    '---',
    ...Array.from({ length: tasks }, (_, i) => [
      `### Task ${i + 1}: ${service} task ${i + 1}`,
      '**Files:**',
      `- Modify: \`${service}/f${i + 1}.py\``,
      '',
    ]).flat(),
  ].join('\n')

const REFUNDS = { 'lib-common': [], orders: ['lib-common'], payments: ['orders'] }

/** The examples/monorepo layout with the refunds plan; lib-common is done, orders has a ledger. */
const monorepo = (): Record<string, string> => ({
  'lib-common/pyproject.toml': '',
  'orders/pyproject.toml': '',
  'payments/pyproject.toml': '',
  'billing/pyproject.toml': '',
  'README.md': '# repo',
  [PLAN]: rootPlan(REFUNDS),
  [`lib-common/${PLAN}`]: servicePlan('lib-common', 'completed', 3),
  [`orders/${PLAN}`]: servicePlan('orders', 'active', 4),
  [`payments/${PLAN}`]: servicePlan('payments', 'active', 5),
  '.superpowers/sdd/2026-11-05-refunds-2/plan-path': `orders/${PLAN}\n`,
  '.superpowers/sdd/2026-11-05-refunds-2/progress.md': '# ledger\nTask 1: complete (abc123)\n',
  'todos/001-pending-p2-orders-refund.md': 'Fix orders/api.py refund rounding',
  'todos/002-complete-p2-orders-x.md': 'orders/ done already',
})

type GitResult = { exitCode: number; stdout: string }
type Git = (argv: readonly string[], cwd: string) => GitResult | Promise<GitResult>

const NUMSTAT = ['3\t1\tlib-common/a.py', '10\t0\torders/b.py', '2\t2\tdocs/x.md', '1\t0\tbilling/c.py'].join('\n')

const okGit =
  (worktrees = `worktree ${ROOT}\nHEAD abc\nbranch refs/heads/feat/refunds\n`): Git =>
  argv => {
    const sub = argv.slice(1).join(' ')
    if (sub === 'worktree list --porcelain') return { exitCode: 0, stdout: worktrees }
    if (sub === 'rev-parse --abbrev-ref HEAD') return { exitCode: 0, stdout: 'feat/refunds\n' }
    if (sub === 'merge-base HEAD origin/HEAD') return { exitCode: 0, stdout: 'base123\n' }
    if (sub === 'diff --numstat --no-renames base123') return { exitCode: 0, stdout: NUMSTAT }
    if (sub === 'ls-files --others --exclude-standard') return { exitCode: 0, stdout: 'orders/new.py\n' }
    return { exitCode: 128, stdout: '' }
  }

const brokenGit: Git = () => ({ exitCode: 128, stdout: '' })

type World = {
  submitted: string[]
  status: (string | undefined)[]
  toasts: string[]
  gitCalls: { argv: string; cwd: string }[]
  open: Set<string>
  /** Absolute path -> mtime the fs answers; a file not listed stats at 0. */
  mtimes: Record<string, number>
  /** Commands `$.command.list()` answers. */
  commands: string[]
  /** When set, `$.command.run` and `$.prompt.submit` fail as the engine refusing them. */
  failActions: boolean
  /** What `$.ui.open` answers; false as on a terminal too narrow for an unasked pane. */
  isPlaced: boolean
  /** The live file tree, by absolute path: change it to write a file. */
  files: Record<string, string>
  /** What `$.agent.list()` answers. */
  agents: AgentInfo[]
}

/** Stands in for the engine: a file tree under ROOT (relative keys), git, the prompt and the status line. */
const world = (on: On, files: Record<string, string>, git: Git = okGit(), root = ROOT): World => {
  const abs: Record<string, string> = {}
  for (const [k, v] of Object.entries(files)) abs[k.startsWith('/') ? k : `${root}/${k}`] = v
  const isDir = (p: string) => Object.keys(abs).some(k => k.startsWith(`${p}/`))
  const w: World = {
    submitted: [],
    status: [],
    toasts: [],
    gitCalls: [],
    open: new Set(),
    mtimes: {},
    commands: ['services', 'workflows:work', 'workflows:review'],
    isPlaced: true,
    failActions: false,
    files: abs,
    agents: [],
  }

  on('agent.list', () => ({ value: w.agents }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('fs.stat', (_, e) => ({
    value: { kind: 'file', size: 0, mtimeMs: Object.hasOwn(w.mtimes, e.path) ? w.mtimes[e.path] : 0, isLink: false },
  }))
  on('command.list', () => ({
    value: w.commands.map(name => ({ name, description: '', source: 'plugin' })),
  }))
  on('ui.toast', (_, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', (_, e) => {
    w.open.add(e.id)
    return { value: w.isPlaced ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } }
  })
  on('ui.close', (_, e) => {
    w.open.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: [...w.open].map(id => ({ id, title: 'Services', isShown: true, isFocused: false, isPlaced: w.isPlaced })),
  }))

  on('session.cwd', () => ({ value: root }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'services' } }))
  on('fs.read', (_, e) => (Object.hasOwn(abs, e.path) ? { value: abs[e.path] } : { deny: `ENOENT ${e.path}` }))
  on('fs.exists', (_, e) => ({ value: Object.hasOwn(abs, e.path) || isDir(e.path) }))
  on('fs.list', (_, e) => {
    if (!isDir(e.path)) return { deny: `ENOENT ${e.path}` }
    const seen = new Map<string, 'file' | 'dir'>()
    for (const k of Object.keys(abs)) {
      if (!k.startsWith(`${e.path}/`)) continue
      const rest = k.slice(e.path.length + 1)
      const slash = rest.indexOf('/')
      seen.set(slash === -1 ? rest : rest.slice(0, slash), slash === -1 ? 'file' : 'dir')
    }
    return {
      value: [...seen].map(([name, kind]) => ({ name, kind, size: 0, mtimeMs: 1000, isLink: false })),
    }
  })
  on('process.run', async (_, e) => {
    const cwd = e.init?.cwd ?? root
    w.gitCalls.push({ argv: e.argv.join(' '), cwd })
    const r = e.argv[0] === 'git' ? await git(e.argv, cwd) : { exitCode: 127, stdout: '' }
    return { value: { ...r, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('prompt.submit', (_, e) => {
    if (w.failActions) throw new Error('no session')
    w.submitted.push(e.text)
    return { text: e.text }
  })
  // A slash command reaches the engine as command.run, never as a prompt: record it as typed.
  on('command.run', { command: 'workflows:work' }, (_, e) => {
    if (w.failActions) throw new Error('Unknown command: workflows:work')
    w.submitted.push(`/${e.command} ${e.args}`)
    return { text: '' }
  })
  on('command.run', { command: 'workflows:review' }, (_, e) => {
    w.submitted.push(`/${e.command} ${e.args}`)
    return { text: '' }
  })
  on('ui.status', (_, e) => {
    w.status.push(e.text)
    return { value: undefined }
  })
  on('tool.call', (_, e) =>
    e.tool === 'Bash'
      ? { result: { stdout: '===== 1 failed, 2 passed in 0.2s =====', stderr: '', interrupted: false } }
      : { result: {} },
  )
  return w
}

const rowKeys = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(b => b.key)

test('rows render in wave order with progress and waiting', async ($, on) => {
  const clock = mock.clock(on, { now: 5000 })
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const keys = await rowKeys(ui)
    expect(keys.slice(0, 4)).toEqual(['lib-common', 'orders', 'payments', 'billing'])
    expect((await ui.find({ key: 'lib-common' }))?.text).toContain('3/3 ✓')
    expect((await ui.find({ key: 'lib-common' }))?.text).toContain('+3 −1  1 file')
    expect((await ui.find({ key: 'orders' }))?.text).toContain('1/4')
    expect((await ui.find({ key: 'orders' }))?.text).toContain('+10 −0  2 files')
    expect((await ui.find({ key: 'orders' }))?.text).toContain('1 todo')
    expect((await ui.find({ key: 'payments' }))?.text).toContain('waiting on orders')
    expect(await ui.find({ type: 'Text', text: '🌊 Wave 1' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '🌊 Wave 3' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /branch: feat\/refunds · watching \./ })).toBeDefined()
    await ui.unmount()
  }
})

test('a changed service outside the plan shows a warning', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'billing' }))?.text).toContain('⚠')
  expect((await ui.find({ key: 'orders' }))?.text).not.toContain('⚠')
  await ui.unmount()
})

test('Start work on a ready service submits the per-service run', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  await ui.press({ key: 'orders' })
  expect(await ui.find({ type: 'Text', text: /orders › tasks/ })).toBeDefined()
  await ui.press({ key: 'start' })
  expect(w.submitted).toEqual([`/workflows:work orders/${PLAN} --services orders --no-ship`])
  await ui.unmount()
})

test('a waiting or done service has no Start work', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'payments' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  expect(await ui.find({ key: 'open' })).toBeDefined()
  await ui.press({ key: 'lib-common' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  await ui.unmount()
})

test('Ship appears once every per-service plan is completed', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, {
    ...monorepo(),
    [`orders/${PLAN}`]: servicePlan('orders', 'completed', 4),
    [`payments/${PLAN}`]: servicePlan('payments', 'completed', 5),
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'ship' })
  expect(w.submitted).toEqual([`/workflows:work ${PLAN}`])
  expect(w.status.at(-1)).toBe('🎯 affects 3 · 🚢 ready to ship')
  await ui.unmount()
})

test('Ship is absent while a service is not done', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: 'ship' })).toBeUndefined()
  await ui.unmount()
})

test('Switch plan pins the next plan and the rows follow it', async ($, on) => {
  const clock = mock.clock(on)
  world(on, {
    ...monorepo(),
    [OLDER]: rootPlan({ billing: [] }),
    [`billing/${OLDER}`]: servicePlan('billing', 'active', 2),
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /plan: 2026-11-05-refunds\.md/ })).toBeDefined()
  await ui.press({ key: 'switch' })
  expect(await ui.find({ type: 'Text', text: /plan: 2026-11-04-older\.md/ })).toBeDefined()
  expect((await rowKeys(ui))[0]).toBe('billing')
  expect((await ui.find({ key: 'billing' }))?.text).toContain('0/2')
  expect((await ui.find({ key: 'lib-common' }))?.text).toContain('⚠')
  await ui.press({ key: 'switch' })
  expect(await ui.find({ type: 'Text', text: /plan: 2026-11-05-refunds\.md/ })).toBeDefined()
  await ui.unmount()
})

test('Switch plan is absent with a single plan', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: 'switch' })).toBeUndefined()
  await ui.unmount()
})

test('Open plan and Show diff ask Claude about the selected service', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'orders' })
  await ui.press({ key: 'open' })
  await ui.press({ key: 'diff' })
  expect(w.submitted).toEqual([`Show me orders/${PLAN}`, 'Summarize the changes in orders/ on this branch.'])
  await ui.unmount()
})

test('an observed pytest run shows on its service and goes stale after an edit', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()

  await $.tool.call({ tool: 'Bash', command: 'cd orders && poetry run pytest' })
  let ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('tests ✗')
  expect((await ui.find({ key: 'orders' }))?.text).not.toContain('stale')
  await ui.unmount()

  await clock.advance(2000)
  expect(w.status.at(-1)).toBe('🎯 affects 3 · 2 changed · 🚧 orders 1/4 · 🧪 tests ✗ orders')

  await clock.advance(1000)
  await $.tool.call({ tool: 'Edit', file_path: `${ROOT}/orders/x.py`, old_string: 'a', new_string: 'b' })
  ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('tests ✗ (stale)')
  await ui.unmount()
})

test('a test result shows its age', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.tool.call({ tool: 'Bash', command: 'cd orders && poetry run pytest' })

  const ageAt = async (ms: number) => {
    await clock.set(10_000 + ms)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const text = (await ui.find({ key: 'orders' }))?.text
    await ui.unmount()
    return text
  }
  expect(await ageAt(30_000)).toContain('tests ✗ · just now')
  expect(await ageAt(150_000)).toContain('tests ✗ · 2 min ago')
  expect(await ageAt(2 * 3600_000)).toContain('tests ✗ · 2 h ago')
})

test('tool calls coalesce into one refresh per two seconds', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const before = w.gitCalls.filter(c => c.argv.startsWith('git diff')).length
  await $.tool.call({ tool: 'Edit', file_path: `${ROOT}/orders/x.py`, old_string: 'a', new_string: 'b' })
  await $.tool.call({ tool: 'Write', file_path: `${ROOT}/orders/y.py`, content: 'x' })
  await clock.advance(1999)
  expect(w.gitCalls.filter(c => c.argv.startsWith('git diff')).length).toBe(before)
  await clock.advance(1)
  expect(w.gitCalls.filter(c => c.argv.startsWith('git diff')).length).toBe(before + 1)
})

test('the watched checkout is the worktree whose ledger names the plan', async ($, on) => {
  const clock = mock.clock(on)
  const wt = '/work/refunds'
  const w = world(
    on,
    {
      ...monorepo(),
      '.superpowers/sdd/2026-11-05-refunds-2/plan-path': 'docs/superpowers/plans/other.md\n',
      [`${wt}/.superpowers/sdd/2026-11-05-refunds/plan-path`]: `${PLAN}\n`,
    },
    okGit(`worktree ${ROOT}\nHEAD abc\n\nworktree ${wt}\nHEAD def\nbranch refs/heads/feat/refunds\n`),
  )
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /watching \.\.\/work\/refunds/ })).toBeDefined()
  expect(w.gitCalls.some(c => c.argv.startsWith('git diff') && c.cwd === wt)).toBe(true)
  await ui.unmount()
})

test('/services toggles the pane', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.command.run({ command: 'services', args: '' })
  expect([...w.open]).toEqual(['services-pane'])
  await $.command.run({ command: 'services', args: '' })
  expect([...w.open]).toEqual([])
})

test('Review Focus 1: no plan lists services with changes and no waves or actions', async ($, on) => {
  const clock = mock.clock(on)
  const files = monorepo()
  for (const k of Object.keys(files)) if (k.includes('docs/superpowers/plans')) delete files[k]
  world(on, files)
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'lib-common' }))?.text).toContain('+3 −1  1 file')
  expect(await ui.find({ type: 'Text', text: /Wave/ })).toBeUndefined()
  await ui.press({ key: 'orders' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  expect(await ui.find({ key: 'ship' })).toBeUndefined()
  await ui.unmount()
})

test('Review Focus 2: git failing shows git unavailable per row', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo(), brokenGit)
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const name of ['lib-common', 'orders', 'payments', 'billing']) {
    expect((await ui.find({ key: name }))?.text).toContain('git unavailable')
  }
  await ui.unmount()
})

test('Review Focus 3: a planned service with no folder shows no plan and no Start work', async ($, on) => {
  const clock = mock.clock(on)
  world(on, { ...monorepo(), [PLAN]: rootPlan({ ...REFUNDS, 'refunds-svc': [] }) })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'refunds-svc' }))?.text).toContain('no plan')
  await ui.press({ key: 'refunds-svc' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  await ui.unmount()
})

test('Review Focus 5: a single-service repo says so', async ($, on) => {
  const clock = mock.clock(on)
  world(on, { 'pyproject.toml': '', 'src/app.py': '' })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: 'No services found (single-service repo).' })).toBeDefined()
  await ui.unmount()
})

test('F1: a file changed in the service after the run marks it stale, with no Edit call', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.tool.call({ tool: 'Bash', command: 'cd orders && poetry run pytest' })
  await clock.advance(2000)
  let ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).not.toContain('stale')
  await ui.unmount()
  // A formatter rewrites orders/b.py after the run (a Bash call, not Edit).
  w.mtimes[`${ROOT}/orders/b.py`] = 11_000
  await $.tool.call({ tool: 'Bash', command: 'ruff check --fix .' })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('tests ✗ (stale)')
  await ui.unmount()
  expect(w.status.at(-1)).toBe('🎯 affects 3 · 2 changed · 🚧 orders 1/4 · 🧪 tests ✗ orders (stale)')
})

test('F2: the status line marks a stale failing run', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.tool.call({ tool: 'Bash', command: 'cd orders && poetry run pytest' })
  await clock.advance(1000)
  await $.tool.call({ tool: 'Edit', file_path: `${ROOT}/orders/x.py`, old_string: 'a', new_string: 'b' })
  await clock.advance(2000)
  expect(w.status.at(-1)).toBe('🎯 affects 3 · 2 changed · 🚧 orders 1/4 · 🧪 tests ✗ orders (stale)')
})

test('F3: a refused refresh timer does not stop later refreshes', async ($, on) => {
  // Registered before the mock clock so it stands above it and sees the plugin's wait first.
  let refusals = 1
  on('clock.after', { ms: 2000 }, ($, e, next) => (refusals-- > 0 ? { deny: 'refused' } : next(e)))
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const diffs = () => w.gitCalls.filter(c => c.argv.startsWith('git diff')).length
  const before = diffs()
  await $.tool.call({ tool: 'Edit', file_path: `${ROOT}/orders/x.py`, old_string: 'a', new_string: 'b' })
  await clock.advance(10_000)
  expect(diffs()).toBe(before)
  await $.tool.call({ tool: 'Edit', file_path: `${ROOT}/orders/x.py`, old_string: 'a', new_string: 'b' })
  await clock.advance(2000)
  expect(diffs()).toBe(before + 1)
})

test('F4: an older refresh that finishes last does not overwrite a newer one', async ($, on) => {
  const clock = mock.clock(on)
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  let numstat = '3\t1\tlib-common/a.py'
  let diffCalls = 0
  // The first build's diff waits on the gate and answers what was true then; later ones answer at once.
  const git: Git = async argv => {
    if (argv[1] !== 'diff') return okGit()(argv, ROOT)
    const answer = { exitCode: 0, stdout: numstat }
    if (diffCalls++ === 0) await gate
    return answer
  }
  world(on, monorepo(), git)
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  numstat = '7\t0\tlib-common/a.py'
  await $.command.run({ command: 'services', args: '' })
  release()
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'lib-common' }))?.text).toContain('+7 −0')
  await ui.unmount()
})

test('F5: a failing press shows a toast', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  w.failActions = true
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'orders' })
  await ui.press({ key: 'start' })
  await ui.press({ key: 'open' })
  expect(w.toasts.length).toBe(2)
  expect(w.toasts[0]).toMatch(/^services-pane: Start work failed/)
  await ui.unmount()
})

test('F5: Start work and Ship hide when /workflows:work is not available', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, {
    ...monorepo(),
    [`orders/${PLAN}`]: servicePlan('orders', 'completed', 4),
    [`payments/${PLAN}`]: servicePlan('payments', 'completed', 5),
    [`lib-common/${PLAN}`]: servicePlan('lib-common', 'active', 3),
  })
  w.commands = ['services']
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'lib-common' })
  expect(await ui.find({ key: 'start' })).toBeUndefined()
  expect(await ui.find({ key: 'open' })).toBeDefined()
  await ui.unmount()
})

test('F5: a plugin-prefixed workflows:work command is used by its full name', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  w.commands = ['services', 'py-micro-superpowers:workflows:work']
  const ran: string[] = []
  on('command.run', { command: 'py-micro-superpowers:workflows:work' }, (_, e) => {
    ran.push(`/${e.command} ${e.args}`)
    return { text: '' }
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'orders' })
  await ui.press({ key: 'start' })
  expect(ran).toEqual([`/py-micro-superpowers:workflows:work orders/${PLAN} --services orders --no-ship`])
  await ui.unmount()
})

test('F6: the age label updates while idle with the pane open', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.command.run({ command: 'services', args: '' })
  await $.tool.call({ tool: 'Bash', command: 'cd orders && poetry run pytest' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('just now')
  await clock.advance(180_000)
  expect((await ui.find({ key: 'orders' }))?.text).toContain('tests ✗ · 3 min ago')
  await ui.unmount()
})

test('F7: an absolute cd into a service is attributed to it', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.tool.call({ tool: 'Bash', command: `cd ${ROOT}/orders && poetry run pytest` })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('tests ✗')
  await ui.unmount()
})

const ROSTER = '---\nreview_agents: [python-quality-reviewer, fastapi-reviewer]\n---\n'

/** monorepo() with real pyproject files and a root roster; billing has its own, without the Django reviewer. */
const described = (): Record<string, string> => ({
  ...monorepo(),
  'lib-common/pyproject.toml':
    '[project]\nname = "lib_common"\ndescription = "Shared DTOs"\nrequires-python = ">=3.12"\ndependencies = ["pydantic>=2.9"]\n',
  'orders/pyproject.toml': '[project]\nname = "orders"\ndependencies = ["fastapi", "lib-common"]\n',
  'payments/pyproject.toml': '[project]\nname = "payments"\ndependencies = [\n  "fastapi",\n  "httpx",\n]\n',
  'billing/pyproject.toml': '[project]\nname = "billing"\ndependencies = ["Django>=5", "lib-common"]\n',
  'py-micro-superpowers.local.md': ROSTER,
  'billing/py-micro-superpowers.local.md': '---\nreview_agents:\n  - python-quality-reviewer\n  - postgresql-reviewer\n---\n',
})

test('rows say what each service is, its own reviewers and gaps; the header has the shared ones', async ($, on) => {
  const clock = mock.clock(on)
  world(on, described())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'lib-common' }))?.text).toMatch(/lib-common\s+📦 lib\s+Pydantic · 🐍 py≥3\.12/)
  expect((await ui.find({ key: 'payments' }))?.text).toMatch(/payments\s+🚀 service\s+FastAPI, HTTPX/)
  const billing = (await ui.find({ key: 'billing' }))?.text
  expect(billing).toContain('Django')
  expect(billing).toContain('+postgresql')
  expect(billing).toContain('⚠ no django-reviewer')
  expect(
    await ui.find({ type: 'Text', text: '🔍 reviewers (all): python-quality, code-simplicity · migration if migrations change' }),
  ).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '🎯 affects 3 of 4 services · 2 of 3 changed' })).toBeDefined()
  await ui.press({ key: 'lib-common' })
  expect(await ui.find({ type: 'Text', text: '  Shared DTOs' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  👥 used by orders, billing' })).toBeDefined()
  await ui.unmount()
})

test('without a local.md the header points at /setup', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: '🔍 reviewers: not configured, run /setup' })).toBeDefined()
  await ui.unmount()
})

test('selecting a service shows why it depends on another and which files are planned', async ($, on) => {
  const clock = mock.clock(on)
  world(on, {
    ...described(),
    [PLAN]: rootPlan(REFUNDS).replace('- service: lib-common', '- service: lib-common\n        reason: "needs REFUNDED"'),
    [`orders/${PLAN}`]: '### Task 1: Refund\n**Files:**\n- Modify: `orders/b.py`\n- Create: `orders/later.py`\n',
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'orders' })
  expect(await ui.find({ type: 'Text', text: '  🔗 depends on lib-common: needs REFUNDED' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '      ✓ orders/b.py' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '      · orders/later.py' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '📝 orders › changes · 1 not in its plan' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '  new  orders/new.py  (unplanned)' })).toBeDefined()
  await ui.unmount()
})

test('a changed library marks its unplanned users for a retest until their tests run', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const w = world(on, described())
  w.mtimes[`${ROOT}/lib-common/a.py`] = 9000
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  let ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'billing' }))?.text).toContain('retest: lib-common changed')
  expect((await ui.find({ key: 'orders' }))?.text).not.toContain('retest')
  await ui.unmount()
  await $.tool.call({ tool: 'Bash', command: 'cd billing && poetry run pytest' })
  ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'billing' }))?.text).not.toContain('retest')
  await ui.unmount()
})

test('changing now follows an edit for two minutes, and a plan file does not count', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const payments = async () => {
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const text = (await ui.find({ key: 'payments' }))?.text
    await ui.unmount()
    return text
  }
  await $.tool.call({ tool: 'Write', file_path: `${ROOT}/payments/${PLAN}`, content: 'x' })
  expect(await payments()).not.toContain('changing now')
  expect(await payments()).toContain('no changes yet')
  await $.tool.call({ tool: 'Write', file_path: `${ROOT}/payments/x.py`, content: 'x' })
  expect(await payments()).toContain('changing now')
  await clock.advance(120_000)
  expect(await payments()).not.toContain('changing now')
})

test('Review runs on the selected service, naming the branch of another worktree', async ($, on) => {
  const clock = mock.clock(on)
  const wt = '/work/refunds'
  const w = world(
    on,
    { ...monorepo(), [`${wt}/.superpowers/sdd/x/plan-path`]: `${PLAN}\n`, '.superpowers/sdd/2026-11-05-refunds-2/plan-path': 'other' },
    okGit(`worktree ${ROOT}\n\nworktree ${wt}\n`),
  )
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'payments' })
  expect(await ui.find({ key: 'review' })).toBeUndefined()
  await ui.press({ key: 'orders' })
  await ui.press({ key: 'review' })
  expect(w.submitted).toEqual(['/workflows:review feat/refunds --services orders'])
  await ui.unmount()
})

const NEWER = 'docs/superpowers/plans/2026-11-06-credits.md'
const writeNewPlan = (w: World, status = 'active') => {
  w.files[`${ROOT}/${NEWER}`] = rootPlan({ payments: [] }).replace('status: active', `status: ${status}`)
}

test('a plan written in the session opens the pane once and replaces a pinned one', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, { ...monorepo(), [OLDER]: rootPlan({ billing: [] }) })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect([...w.open]).toEqual([])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'switch' })
  writeNewPlan(w)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(2000)
  expect([...w.open]).toEqual(['services-pane'])
  expect(await ui.find({ type: 'Text', text: /plan: 2026-11-06-credits\.md/ })).toBeDefined()
  expect(w.status.at(-1)).toBe('🎯 affects 1: payments')
  await $.command.run({ command: 'services', args: '' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(2000)
  expect([...w.open]).toEqual([])
  await ui.unmount()
})

test('a new plan that is already completed opens nothing and has no status line', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  writeNewPlan(w, 'completed')
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(2000)
  expect([...w.open]).toEqual([])
  expect(w.status.at(-1)).toBeUndefined()
})

test('where the pane cannot be drawn a toast names the services, and /services still opens it', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  w.isPlaced = false
  writeNewPlan(w)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(2000)
  expect(w.toasts).toEqual(['🎯 Plan affects 1: payments. /services shows them.'])
  await $.command.run({ command: 'services', args: '' })
  expect([...w.open]).toEqual(['services-pane'])
})

test('nested services are found, and a plan may use the folder name', async ($, on) => {
  const clock = mock.clock(on)
  world(on, {
    'orders/pyproject.toml': '',
    'services/billing/pyproject.toml': '',
    [PLAN]: rootPlan({ billing: [] }),
    [`services/billing/${PLAN}`]: servicePlan('billing', 'active', 2),
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await rowKeys(ui)).slice(0, 2)).toEqual(['services/billing', 'orders'])
  expect((await ui.find({ key: 'services/billing' }))?.text).toContain('0/2')
  await ui.unmount()
})

test('a uv workspace lists its members, minus the excluded ones', async ($, on) => {
  const clock = mock.clock(on)
  world(on, {
    'pyproject.toml': '[tool.uv.workspace]\nmembers = [\n  "packages/*", # all\n  "apps/**",\n]\nexclude = ["packages/old"]\n',
    'packages/a/pyproject.toml': '',
    'packages/old/pyproject.toml': '',
    'apps/web/api/pyproject.toml': '',
    'tools/pyproject.toml': '',
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await rowKeys(ui)).slice(0, 2)).toEqual(['apps/web/api', 'packages/a'])
  expect(await ui.find({ key: 'tools' })).toBeUndefined()
  expect(await ui.find({ key: 'packages/old' })).toBeUndefined()
  await ui.unmount()
})

test('rows carry their state as an emoji, a colour and a progress bar', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await ui.find({ key: 'lib-common' }))?.text).toContain('✅ lib-common')
  expect((await ui.find({ key: 'lib-common' }))?.text).toContain('plan ▰▰▰▰▰ 3/3 ✓')
  expect((await ui.find({ key: 'orders' }))?.text).toContain('🚧 orders')
  expect((await ui.find({ key: 'orders' }))?.text).toContain('plan ▰▱▱▱▱ 1/4')
  expect((await ui.find({ key: 'payments' }))?.text).toContain('⚪ payments')
  const added = (await ui.findAll({ type: 'Text' })).filter(t => t.text === '+10')
  expect(added.map(t => t.props.color)).toEqual(['success'])
  await ui.press({ key: 'orders' })
  expect((await ui.find({ key: 'orders' }))?.text).toContain('▾ 🚧 orders')
  await ui.unmount()
})

/** The name Claude Code registers the command under: plugin, folder, then the command's own name. */
const REGISTERED_PLAN = 'py-micro-superpowers:workflows:workflows:plan'
const WORKSPACE = '.superpowers/sdd/2026-11-05-refunds-2'

test('Now shows the stage, the open task, overall progress, running agents and what is next', async ($, on) => {
  const clock = mock.clock(on, { now: 200_000 })
  const w = world(on, { ...monorepo(), [`${WORKSPACE}/task-1-brief.md`]: '', [`${WORKSPACE}/task-2-brief.md`]: '' })
  const agent = { type: 'general-purpose', kind: 'local_agent', taskStatus: 'running', label: '', cwd: ROOT, tokenCount: 0, tokenSamples: [], hasRow: true } as const
  w.agents = [
    { ...agent, id: 'a', description: 'Implement Task 2: refund', status: 'running', startTime: 20_000 },
    { ...agent, id: 'b', description: 'Finished one', status: 'completed', startTime: 10_000 },
    { ...agent, id: 'c', description: 'Another mod', status: 'running', startTime: 10_000, spawnedBy: 'other' },
  ]
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: '🔨 Building  🟢 running' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '🚀 orders · task 2 of 4: orders task 2' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '▰▱▱▱▱ 4 of 12 tasks · 1 of 3 services done' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '🤖 Implement Task 2: refund · 3 min' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Finished one|Another mod/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '👉 next: payments' })).toBeDefined()
  await ui.unmount()
})

test('Now follows the workflow and whose turn it is', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  on('command.run', { command: REGISTERED_PLAN }, () => ({ text: '' }))
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: '👉 next: payments' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: '💤 Nothing in progress' })).toBeDefined()
  await $.command.run({ command: REGISTERED_PLAN, args: '' })
  expect(await ui.find({ type: 'Text', text: '📋 Planning  🟢 running' })).toBeDefined()
  await $.turn.complete({ turnId: 't', text: '', reason: 'answer' })
  expect(await ui.find({ type: 'Text', text: /👉 next/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '📋 Planning  ⏸  your turn' })).toBeDefined()
  await $.turn.start({ turnId: 'u', text: 'go' })
  await $.turn.complete({ turnId: 'agent', text: '', reason: 'answer', agentId: 'a' })
  expect(await ui.find({ type: 'Text', text: '📋 Planning  🟢 running' })).toBeDefined()
  await $.turn.complete({ turnId: 'u', text: '', reason: 'aborted' })
  expect(await ui.find({ type: 'Text', text: '📋 Planning  🛑 stopped' })).toBeDefined()
  await ui.unmount()
})

test('finished tasks stay counted after the executor deletes its ledger', async ($, on) => {
  const clock = mock.clock(on)
  const w = world(on, {
    ...monorepo(),
    [`payments/${PLAN}`]: servicePlan('payments', 'completed', 5),
    [`${WORKSPACE}/progress.md`]: [1, 2, 3, 4].map(n => `Task ${n}: complete (x)`).join('\n'),
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  await $.tool.call({ tool: 'Skill', skill: 'py-micro-superpowers:workflows:work' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /🔎 Final review/ })).toBeDefined()
  for (const path of Object.keys(w.files)) if (path.includes('/sdd/')) delete w.files[path]
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await clock.advance(2000)
  expect((await ui.find({ key: 'orders' }))?.text).toContain('4/4')
  expect((await ui.find({ key: 'orders' }))?.text).toContain('🚦 checks pending')
  expect(await ui.find({ type: 'Text', text: /🚦 Quality gate/ })).toBeDefined()
  await ui.unmount()
})

test('pressing the open service again, or Close, hides its details; another service replaces them', async ($, on) => {
  const clock = mock.clock(on)
  world(on, monorepo())
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const isOpen = async (name: string) => (await ui.find({ type: 'Text', text: `📋 ${name} › tasks` })) !== undefined
  expect(await ui.find({ key: 'close' })).toBeUndefined()
  await ui.press({ key: 'orders' })
  expect(await isOpen('orders')).toBe(true)
  expect((await ui.findAll({ type: 'Text' })).filter(t => t.text === '📋 orders › tasks').length).toBe(1)
  await ui.press({ key: 'orders' })
  expect(await isOpen('orders')).toBe(false)
  expect((await ui.find({ key: 'orders' }))?.text).toContain('▸ 🚧 orders')
  await ui.press({ key: 'orders' })
  await ui.press({ key: 'payments' })
  expect([await isOpen('orders'), await isOpen('payments')]).toEqual([false, true])
  await ui.press({ key: 'close' })
  expect(await isOpen('payments')).toBe(false)
  expect(await ui.find({ key: 'diff' })).toBeUndefined()
  await ui.unmount()
})
