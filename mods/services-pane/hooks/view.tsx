import type { EngineInterface, RenderElement, RenderInput, ThemeKey } from 'claude-code'

import type { Activity, ServiceRow, Snapshot, TestRun } from '../types/index'
import { currentService, hasAllTasksDone, nextService, stageLabel, stateNow, workflowOf } from './now'
import { pythonLabel } from './pyproject'
import { isStale } from './pytest'
import { MIGRATION, sharedReviewers, shortReviewer } from './reviewers'
import { basename } from './services'
import { changedAt, hasChanges, isChangingNow, isTouched, retestFor, unplannedFiles } from './signals'
import { pinPlan, readActivity, readEdits, readSelected, readSnapshot, readTests, recordActivity, select } from './state'

const MAX_CHANGED_FILES = 20
const MAX_TECHNOLOGIES = 4
const MAX_NAMES = 4
const BAR_CELLS = 5
const MAX_AGENTS = 6

/** A run of text in one style; colours are theme keys, so they follow the person's theme. */
type Bit = { text: string; color?: ThemeKey; dim?: boolean; bold?: boolean }

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

const changesBits = (row: ServiceRow): Bit[] => {
  if (row.changes === null) return [{ text: 'git unavailable', dim: true }]
  if (row.changes.length === 0) return row.inPlan ? [{ text: 'no changes yet', dim: true }] : []
  const added = row.changes.reduce((sum, c) => sum + c.added, 0)
  const removed = row.changes.reduce((sum, c) => sum + c.removed, 0)
  const isAllNew = row.changes.every(c => c.isNew)
  // git counts no lines for files it does not track yet.
  if (isAllNew) return [{ text: plural(row.changes.length, 'new file'), color: 'success' }]
  return [
    { text: `+${added}`, color: 'success' },
    { text: ` −${removed}`, color: 'error' },
    { text: `  ${plural(row.changes.length, 'file')}` },
  ]
}

/** `▰▰▱▱▱` for 2 of 5; full only when everything is done. */
export const progressBar = (done: number, total: number): string => {
  const filled = total === 0 ? 0 : Math.floor((done / total) * BAR_CELLS)
  return '▰'.repeat(filled) + '▱'.repeat(BAR_CELLS - filled)
}

/** `just now` under a minute, then `N min ago`, then `N h ago` from an hour. */
export const ageLabel = (at: number, now: number): string => {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000)
  if (minutes < 1) return 'just now'
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`
}

const testsBit = (run: TestRun, lastChangeAt: number | undefined, now: number): Bit => {
  const stale = isStale(run, lastChangeAt)
  return {
    text: `🧪 tests ${run.passed ? '✓' : '✗'}${stale ? ' (stale)' : ''} · ${ageLabel(run.at, now)}`,
    color: stale ? 'warning' : run.passed ? 'success' : 'error',
  }
}

/** True when Start work applies: a per-service plan, nothing to wait on, not done. */
export const canStart = (row: ServiceRow): boolean => row.planPath !== null && row.waitingOn.length === 0 && !row.isDone

/** True when every service the plan names is done and the plan has not shipped. */
export const canShip = (snap: Snapshot): boolean => {
  const rows = planned(snap)
  return snap.rootPlan !== null && snap.rootStatus !== 'completed' && rows.length > 0 && rows.every(r => r.isDone)
}

const planned = (snap: Snapshot): ServiceRow[] => snap.services.filter(r => r.inPlan)

/** `affects 3: lib-common, orders, payments`; past MAX_NAMES the rest are counted. */
export const affectedLabel = (snap: Snapshot): string => {
  const names = planned(snap).map(r => r.name)
  const more = names.length > MAX_NAMES ? ` +${names.length - MAX_NAMES}` : ''
  return `affects ${names.length}: ${names.slice(0, MAX_NAMES).join(', ')}${more}`
}

/**
 * The status line: the affected services until work starts, then progress, e.g.
 * `🎯 affects 3 · 2 changed · 🚧 orders 1/4 · 🧪 tests ✗ payments`. Undefined without a plan in progress.
 */
export const statusLine = (
  snap: Snapshot | null,
  tests: Record<string, TestRun>,
  edits: Record<string, number>,
): string | undefined => {
  if (snap === null || snap.rootPlan === null || snap.rootStatus === 'completed') return undefined
  const rows = planned(snap)
  const parts: string[] = []
  if (canShip(snap)) parts.push(`🎯 affects ${rows.length}`, '🚢 ready to ship')
  else if (rows.every(r => r.done === 0 && !r.isDone && !hasChanges(r))) parts.push(`🎯 ${affectedLabel(snap)}`)
  else {
    parts.push(`🎯 affects ${rows.length}`, `${rows.filter(hasChanges).length} changed`)
    const active = rows.filter(canStart).map(r => `${r.name} ${r.done}/${r.total}`)
    if (active.length > 0) parts.push(`🚧 ${active.join(', ')}`)
  }
  const failing = snap.services.flatMap(r => {
    const run = tests[r.name]
    if (run === undefined || run.passed) return []
    return [isStale(run, changedAt(r, edits)) ? `${r.name} (stale)` : r.name]
  })
  if (failing.length > 0) parts.push(`🧪 tests ✗ ${failing.join(', ')}`)
  return parts.join(' · ')
}

/** What the service is: `🚀 service  FastAPI, HTTPX · 🐍 py≥3.12 · +django`, with only the reviewers others lack. */
const identityBits = (row: ServiceRow, shared: string[]): Bit[] => {
  const technologies = row.technologies.slice(0, MAX_TECHNOLOGIES).join(', ')
  const own = (row.reviewers ?? []).filter(r => !shared.includes(r)).map(r => `+${shortReviewer(r)}`)
  const facts: Bit[] = []
  if (technologies !== '') facts.push({ text: technologies, color: 'suggestion' })
  if (row.python !== null) facts.push({ text: `🐍 ${pythonLabel(row.python)}`, dim: true })
  if (own.length > 0) facts.push({ text: own.join(' '), color: 'planMode' })
  const kind: Bit =
    row.kind === 'lib' ? { text: '📦 lib    ', color: 'merged' } : { text: '🚀 service', color: 'permission' }
  return [kind, ...facts.flatMap((fact, i): Bit[] => [{ text: i === 0 ? '  ' : ' · ', dim: true }, fact])]
}

/** Where the service stands. */
const statusBits = (
  row: ServiceRow,
  rows: ServiceRow[],
  tests: Record<string, TestRun>,
  edits: Record<string, number>,
  now: number,
): Bit[] => {
  const parts: Bit[][] = []
  if (row.inPlan && row.planPath === null) parts.push([{ text: 'no plan', dim: true }])
  else if (row.inPlan) {
    const text = `plan ${progressBar(row.done, row.total)} ${row.done}/${row.total}${row.isDone ? ' ✓' : ''}`
    parts.push([row.isDone ? { text, color: 'success' } : row.done > 0 ? { text, color: 'warning' } : { text, dim: true }])
  }
  const changes = changesBits(row)
  if (changes.length > 0) parts.push(changes)
  if (row.inPlan && hasAllTasksDone(row) && !row.isDone) parts.push([{ text: '🚦 checks pending', color: 'warning' }])
  if (isChangingNow(row, edits, now)) parts.push([{ text: '🔥 changing now', color: 'claude', bold: true }])
  if (row.outOfScope) parts.push([{ text: '⚠ not in plan', color: 'warning', bold: true }])
  // A run over the whole plan moves on before the plans it needs are marked completed.
  if (row.waitingOn.length > 0 && row.currentTask === null && row.done === 0) parts.push([{ text: `⏳ waiting on ${row.waitingOn.join(', ')}`, dim: true }])
  const run = tests[row.name]
  if (run !== undefined) parts.push([testsBit(run, changedAt(row, edits), now)])
  const retest = retestFor(row, rows, tests, edits)
  if (retest.length > 0) parts.push([{ text: `🔁 retest: ${retest.join(', ')} changed`, color: 'warning' }])
  for (const reviewer of row.missingReviewers) parts.push([{ text: `⚠ no ${reviewer}`, color: 'error' }])
  if (row.todos > 0) parts.push([{ text: `📝 ${plural(row.todos, 'todo')}`, color: 'warning' }])
  return parts.flatMap((part, i) => (i === 0 ? part : [{ text: '  ' }, ...part]))
}

/** The row's status mark and the colour its name takes with it. */
const stateOf = (row: ServiceRow): { mark: string; color: ThemeKey } => {
  if (row.isDone) return { mark: '✅', color: 'success' }
  return row.done > 0 || hasChanges(row) ? { mark: '🚧', color: 'warning' } : { mark: '⚪', color: 'text' }
}

/** The reviewers line of the header: who may review every service, and the conditional migration reviewer. */
const reviewersText = (rosters: string[][], shared: string[]): string => {
  if (rosters.length === 0) return '🔍 reviewers: not configured, run /setup'
  const names = shared.map(shortReviewer).join(', ')
  const migration = rosters.every(r => r.includes(MIGRATION)) ? '' : ' · migration if migrations change'
  return `🔍 reviewers (all): ${names}${migration}`
}

const STATES: Record<Activity['state'], Bit> = {
  running: { text: '🟢 running', color: 'success' },
  waiting: { text: '⏸  your turn', color: 'suggestion' },
  asking: { text: '❓ waiting for your answer', color: 'warning', bold: true },
  stopped: { text: '🛑 stopped', color: 'error' },
}

/** `<1 min`, `3 min`, `2 h`. */
const elapsed = (since: number, now: number): string => {
  const minutes = Math.floor(Math.max(0, now - since) / 60_000)
  if (minutes < 1) return '<1 min'
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`
}

/** The Now section, a line of bits each: stage and state, the open task, overall progress, agents, what is next. */
const nowLines = (snap: Snapshot, activity: Activity, now: number): Bit[][] => {
  const stage = stageLabel(activity, snap)
  const state = stateNow(activity, snap)
  const lines: Bit[][] = [
    stage === null
      ? [state === 'running' ? { text: '💬 Chatting', bold: true } : { text: '💤 Nothing in progress', dim: true }]
      : [{ text: stage, color: 'claude', bold: true }, { text: '  ' }, STATES[state]],
  ]
  // The open task and what follows it belong to a run: while planning or reviewing they are noise.
  const isExecuting = activity.workflow === null || activity.workflow === 'work'
  const current = isExecuting ? currentService(snap) : null
  if (current !== null) {
    const task = current.currentTask
    const at = task === null ? 0 : current.tasks.findIndex(t => t.id === task.id) + 1
    lines.push([
      { text: `${current.kind === 'lib' ? '📦' : '🚀'} ${current.name}`, color: 'warning', bold: true },
      { text: task === null ? ` · all ${current.total} tasks done` : ` · task ${at} of ${current.total}: ${task.title}` },
    ])
  }
  const rows = planned(snap)
  const total = rows.reduce((sum, r) => sum + r.total, 0)
  if (total > 0 && snap.rootStatus !== 'completed') {
    const done = rows.reduce((sum, r) => sum + r.done, 0)
    lines.push([
      { text: progressBar(done, total), color: done === total ? 'success' : 'warning' },
      { text: ` ${done} of ${plural(total, 'task')} · ${rows.filter(r => r.isDone).length} of ${plural(rows.length, 'service')} done` },
    ])
  }
  for (const agent of snap.agents.slice(0, MAX_AGENTS)) {
    lines.push([{ text: `🤖 ${agent.description}`, color: 'permission' }, { text: ` · ${elapsed(agent.startedAt, now)}`, dim: true }])
  }
  if (snap.agents.length > MAX_AGENTS) lines.push([{ text: `   +${snap.agents.length - MAX_AGENTS} more agents`, dim: true }])
  const next = !isExecuting || snap.rootStatus === 'completed' ? null : nextService(snap)
  if (next !== null) lines.push([{ text: `👉 next: ${next.name}`, dim: true }])
  return lines
}

/** Asks Claude in the person's words. */
function submit($: EngineInterface, text: string) {
  return $.prompt.submit({ text, asUser: true })
}

/** Runs a `/workflows:*` command as if typed, under the name it is registered by; a plugin may not submit a slash line as a prompt. */
async function run($: EngineInterface, command: string, args: string) {
  // A mod's own hooks do not hear a command it runs itself.
  const workflow = workflowOf(command)
  if (workflow !== null) await recordActivity($, { workflow, state: 'running' })
  return $.command.run({ command, args })
}

/** Runs a press's action; a failure becomes a short toast instead of an unhandled rejection. */
async function attempt($: EngineInterface, label: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action()
  } catch (err) {
    $.ui.toast(`services-pane: ${label} failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/** Draws the Services pane, a box for each service with the open one's details inside, from the stored snapshot; `refresh` rebuilds it (after Switch plan). */
export async function drawPane($: EngineInterface, e: RenderInput<'Pane'>, refresh: () => Promise<void>) {
  const { Box, Text, Button } = $.ui.resolve(e)
  const snap = await readSnapshot($)
  if (snap === null) return <Text dimColor>Loading services…</Text>
  if (snap.services.length === 0) return <Text>No services found (single-service repo).</Text>

  const selected = await readSelected($)
  const tests = await readTests($)
  const edits = await readEdits($)
  const activity = await readActivity($)
  // Redrawn on every refresh and, while the pane is open, once a minute (register.tsx).
  const now = await $.clock.now()
  const width = Math.max(...snap.services.map(r => r.name.length))
  const current = snap.services.find(r => r.name === selected) ?? null
  const rosters = snap.services.map(r => r.reviewers).filter(r => r !== null)
  const shared = sharedReviewers(rosters)

  const styled = (bits: Bit[]) =>
    bits.map(b => (
      <Text color={b.color} dimColor={b.dim} bold={b.bold}>
        {b.text}
      </Text>
    ))

  const details: RenderElement[] = []
  if (current !== null) {
    if (current.description !== null) details.push(<Text>{`  ${current.description}`}</Text>)
    for (const dep of current.dependsOn) {
      details.push(<Text>{`  🔗 depends on ${dep.service}${dep.reason === undefined ? '' : `: ${dep.reason}`}`}</Text>)
    }
    if (current.usedBy.length > 0) details.push(<Text>{`  👥 used by ${current.usedBy.join(', ')}`}</Text>)
    details.push(
      <Text dimColor>
        {`  🔍 may review: ${current.reviewers === null ? 'not configured' : current.reviewers.map(shortReviewer).join(', ')}`}
      </Text>,
    )
    const changes = current.changes ?? []
    const unplanned = unplannedFiles(current.name, current.tasks, changes)
    details.push(<Text bold color="suggestion">{`📋 ${current.name} › tasks`}</Text>)
    if (current.planPath === null) details.push(<Text dimColor>  no per-service plan</Text>)
    for (const task of current.tasks) {
      const isTaskDone = current.doneTasks.includes(task.id)
      details.push(<Text color={isTaskDone ? 'success' : undefined}>{`  ${isTaskDone ? '✓' : '·'} ${task.title}`}</Text>)
      for (const file of task.files) {
        const touched = isTouched(current.name, file, changes)
        details.push(
          <Text color={touched ? 'success' : undefined} dimColor={!touched}>{`      ${touched ? '✓' : '·'} ${file}`}</Text>,
        )
      }
    }
    if (changes.length > 0) {
      const extra = unplanned.length === 0 ? '' : ` · ${unplanned.length} not in its plan`
      details.push(<Text bold color="suggestion">{`📝 ${current.name} › changes${extra}`}</Text>)
      for (const c of changes.slice(0, MAX_CHANGED_FILES)) {
        const count: Bit[] = c.isNew
          ? [{ text: 'new', color: 'success' }]
          : [{ text: `+${c.added}`, color: 'success' }, { text: ` −${c.removed}`, color: 'error' }]
        const note: Bit[] = unplanned.includes(c.path) ? [{ text: '  (unplanned)', color: 'warning' }] : []
        details.push(<Text>{styled([{ text: '  ' }, ...count, { text: `  ${c.path}` }, ...note])}</Text>)
      }
      if (changes.length > MAX_CHANGED_FILES) {
        details.push(<Text dimColor>{`  … ${changes.length - MAX_CHANGED_FILES} more`}</Text>)
      }
    }
    const tested = tests[current.name]
    if (tested !== undefined) {
      details.push(<Text>{styled([testsBit(tested, changedAt(current, edits), now), { text: ` · ${tested.summary}` }])}</Text>)
    }
  }

  /** Buttons of the open service, inside its box. */
  const serviceActions: RenderElement[] = []
  /** Buttons of the whole plan, at the foot of the pane. */
  const actions: RenderElement[] = []
  const workCommand = snap.workCommand
  if (workCommand !== null && current !== null && current.planPath !== null && canStart(current)) {
    const planPath = current.planPath
    const name = current.name
    serviceActions.push(
      <Button
        key="start"
        variant="primary"
        label="🚀 Start work"
        onPress={() => attempt($, 'Start work', () => run($, workCommand, `${planPath} --services ${name} --no-ship`))}
      />,
    )
  }
  const reviewCommand = snap.reviewCommand
  if (reviewCommand !== null && current !== null && hasChanges(current)) {
    // The review defaults to the session's branch: name the watched one when it is in another worktree.
    const target = snap.checkout === '.' || snap.branch === null ? '' : `${snap.branch} `
    const args = `${target}--services ${current.name}`
    serviceActions.push(<Button key="review" label="🔍 Review" onPress={() => attempt($, 'Review', () => run($, reviewCommand, args))} />)
  }
  if (workCommand !== null && canShip(snap) && snap.rootPlan !== null) {
    const rootPlan = snap.rootPlan
    actions.push(
      <Button key="ship" variant="primary" label="🚢 Ship" onPress={() => attempt($, 'Ship', () => run($, workCommand, rootPlan))} />,
    )
  }
  if (current !== null && current.planPath !== null) {
    const planPath = current.planPath
    serviceActions.push(<Button key="open" label="📋 Open plan" onPress={() => attempt($, 'Open plan', () => submit($, `Show me ${planPath}`))} />)
  }
  if (current !== null) {
    const name = current.name
    serviceActions.push(
      <Button
        key="diff"
        label="🔎 Show diff"
        onPress={() => attempt($, 'Show diff', () => submit($, `Summarize the changes in ${name}/ on this branch.`))}
      />,
    )
  }
  serviceActions.push(<Button key="close" label="✕ Close" onPress={() => select($, null)} />)
  if (snap.plans.length > 1) {
    const plans = snap.plans
    const next = plans[(plans.indexOf(snap.rootPlan ?? '') + 1) % plans.length]
    actions.push(
      <Button
        key="switch"
        label="🔀 Switch plan"
        onPress={() =>
          attempt($, 'Switch plan', async () => {
            await pinPlan($, next)
            await refresh()
          })
        }
      />,
    )
  }

  const serviceBox = (row: ServiceRow) => {
    const { mark, color } = stateOf(row)
    const status = statusBits(row, snap.services, tests, edits, now)
    const isSelected = row.name === selected
    return (
      <Box flexDirection="column" borderStyle="round" borderColor={isSelected ? 'claude' : 'promptBorder'} paddingX={1}>
        <Button key={row.name} plain onPress={() => select($, isSelected ? null : row.name)}>
          <Box flexDirection="column">
            <Text>
              <Text color="claude">{isSelected ? '▾ ' : '▸ '}</Text>
              {`${mark} `}
              <Text color={color} bold underline={isSelected}>
                {row.name}
              </Text>
              {' '.repeat(width - row.name.length + 2)}
              {styled(identityBits(row, shared))}
            </Text>
            {status.length > 0 && (
              <Text>
                {'     '}
                {styled(status)}
              </Text>
            )}
          </Box>
        </Button>
        {isSelected && details}
        {isSelected && (
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {serviceActions}
          </Box>
        )}
      </Box>
    )
  }

  const sections: RenderElement[] = []
  if (snap.rootPlan === null) sections.push(...snap.services.map(serviceBox))
  else {
    let wave: number | null = null
    for (const row of snap.services.filter(r => r.inPlan)) {
      if (row.wave !== wave) {
        wave = row.wave
        sections.push(<Text bold color="suggestion">{`🌊 Wave ${wave ?? '?'}`}</Text>)
      }
      sections.push(serviceBox(row))
    }
    const others = snap.services.filter(r => !r.inPlan)
    if (others.length > 0) sections.push(<Text bold color="inactive">💤 Not affected</Text>, ...others.map(serviceBox))
  }

  const affected = planned(snap)
  return (
    <Box flexDirection="column">
      <Box flexDirection="column" borderStyle="round" borderColor="claude" paddingX={1}>
        {nowLines(snap, activity, now).map(line => (
          <Text>{styled(line)}</Text>
        ))}
      </Box>
      <Text dimColor>{`🌿 branch: ${snap.branch ?? 'unknown'} · watching ${snap.checkout}`}</Text>
      <Text dimColor>{snap.rootPlan === null ? '📋 plan: none with services:' : `📋 plan: ${basename(snap.rootPlan)}`}</Text>
      {snap.rootPlan !== null && (
        <Text bold>
          {`🎯 affects ${affected.length} of ${plural(snap.services.length, 'service')} · ${affected.filter(hasChanges).length} of ${affected.length} changed`}
        </Text>
      )}
      <Text dimColor>{reviewersText(rosters, shared)}</Text>
      {sections}
      {actions.length > 0 && (
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {actions}
        </Box>
      )}
    </Box>
  )
}
