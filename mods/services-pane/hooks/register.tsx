import type { EngineInterface, Register, Timer, ToolCallInput, ToolCallResult } from 'claude-code'

import { workflowOf } from './now'
import { parsePytest, pytestService, relativeTo } from './pytest'
import { buildSnapshot, resolvePath } from './snapshot'
import { isWorkflowDoc, serviceForPath } from './services'
import {
  pinPlan,
  readEdits,
  readPinnedPlan,
  readSeenPlans,
  readSnapshot,
  readTests,
  recordActivity,
  recordEdit,
  recordTest,
  writeSeenPlans,
  writeSnapshot,
} from './state'
import { affectedLabel, drawPane, statusLine } from './view'
import type { Activity, Snapshot } from '../types/index'

const PANE = 'services-pane'
const TITLE = 'Services'
const REFRESH_MS = 2000
const OBSERVED = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash'])

const AGE_TICK_MS = 60_000
/** A pending refresh older than this was refused or lost: schedule a new one. */
const PENDING_LOST_MS = 3 * REFRESH_MS

let pendingSince: number | null = null
let ticker: Timer | null = null
let buildSeq = 0

/** Records the plans in `snap`; true when its newest is active and appeared since the session's first snapshot. */
async function isNewPlan($: EngineInterface, snap: Snapshot): Promise<boolean> {
  const seen = await readSeenPlans($)
  const fresh = snap.plans.filter(p => !(seen ?? []).includes(p))
  if (seen === null || fresh.length > 0) await writeSeenPlans($, [...(seen ?? []), ...fresh])
  const newest = snap.plans[0]
  return seen !== null && newest !== undefined && fresh.includes(newest)
}

/** Opens the pane for a plan just written; where it cannot be drawn, a toast names the affected services. */
async function showPlan($: EngineInterface, snap: Snapshot): Promise<void> {
  if ((await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)) return
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  if (opened.isPlaced) startTicker($)
  else $.ui.toast(`🎯 Plan ${affectedLabel(snap)}. /services shows them.`)
}

async function refresh($: EngineInterface): Promise<void> {
  const mine = ++buildSeq
  try {
    const cwd = await $.session.cwd()
    let snap = await buildSnapshot($, cwd)
    // A build that started later owns the state; this older one drops its result.
    if (mine !== buildSeq) return
    const isNew = await isNewPlan($, snap)
    if (isNew && (await readPinnedPlan($)) !== null) {
      await pinPlan($, null)
      snap = await buildSnapshot($, cwd)
    }
    // The rebuild above took time: a newer build may own the state by now.
    if (mine === buildSeq) await writeSnapshot($, snap)
    if (isNew && snap.rootStatus !== 'completed') {
      await showPlan($, snap).catch(err => $.ui.log(`services-pane: open failed: ${String(err)}`, { to: 'debug' }))
    }
    $.ui.status(statusLine(snap, await readTests($), await readEdits($)))
  } catch (err) {
    $.ui.log(`services-pane: refresh failed: ${err instanceof Error ? err.message : String(err)}`, { to: 'debug' })
  }
}

/**
 * At most one refresh per REFRESH_MS: the first call in a window schedules it, the rest ride along.
 * A timer that never fired (refused by a hook) is replaced once it is PENDING_LOST_MS old.
 */
async function scheduleRefresh($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (pendingSince !== null && now - pendingSince < PENDING_LOST_MS) return
  const since = now
  pendingSince = since
  $.clock.after(REFRESH_MS, () => {
    if (pendingSince === since) pendingSince = null
    void refresh($)
  })
}

/** Records what the session is doing and refreshes; best effort, so it never fails the event it watches. */
async function noteActivity($: EngineInterface, change: Partial<Activity>): Promise<void> {
  try {
    await recordActivity($, change)
    await scheduleRefresh($)
  } catch {
    // the pane misses one step; the event goes on
  }
}

/** Redraws the pane once a minute while it is open, so test ages move while idle. */
function startTicker($: EngineInterface): void {
  if (ticker === null) ticker = $.clock.every(AGE_TICK_MS, () => $.ui.invalidate('ui.render'))
}

function stopTicker(): void {
  ticker?.cancel()
  ticker = null
}

/** The service a path (absolute, or relative to the repo) changes, or null; writing a plan or spec changes none. */
const serviceOf = (path: string, roots: string[], services: string[]): string | null => {
  const rel = relativeTo(path, roots)
  const service = rel === null ? null : serviceForPath(rel, services)
  return rel === null || service === null || isWorkflowDoc(service, rel) ? null : service
}

/** What the call printed: core's model-facing text, else the Bash record's streams. */
const outputOf = (ran: ToolCallResult): string => {
  if (ran.deny !== undefined) return ''
  if (typeof ran.text === 'string') return ran.text
  const result: unknown = ran.result
  if (typeof result === 'string') return result
  if (typeof result === 'object' && result !== null) {
    const { stdout, stderr } = result as { stdout?: unknown; stderr?: unknown }
    return [stdout, stderr].filter((s): s is string => typeof s === 'string').join('\n')
  }
  return ''
}

async function observe($: EngineInterface, e: ToolCallInput, ran: ToolCallResult): Promise<void> {
  const snap = await readSnapshot($)
  if (snap === null) return
  const services = snap.services.map(r => r.name)
  const now = await $.clock.now()
  const cwd = await $.session.cwd()
  const roots = [resolvePath(cwd, snap.checkout), cwd]
  if (e.tool === 'Bash') {
    const service = pytestService(e.command, '', services, roots)
    const run = service === null ? null : parsePytest(outputOf(ran), now)
    if (service !== null && run !== null) await recordTest($, service, run)
    return
  }
  const path = e.tool === 'NotebookEdit' ? e.notebook_path : e.tool === 'Edit' || e.tool === 'Write' ? e.file_path : null
  if (path === null) return
  const service = serviceOf(path, roots, services)
  if (service !== null) await recordEdit($, service, now)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'services',
      description: 'Toggle the Services pane: what each service is, its reviewers, what the plan affects and what has changed',
    })
    void refresh($)
    return next(e)
  })

  on('command.run', { command: 'services' }, async $ => {
    // A pane opened for a plan on a narrow terminal is open but undrawn: asking for it draws it.
    if ((await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)) {
      stopTicker()
      await $.ui.close({ id: PANE })
      return { text: 'Services pane closed.' }
    }
    await $.ui.open({ id: PANE, title: TITLE })
    startTicker($)
    await refresh($)
    return { text: 'Services pane opened.' }
  })

  // A workflow starts as a typed command here, or as a Skill call Claude makes (tool.call below).
  // `skill.prompt` would cover both, but the engine's own hooks answer it before a mod hears it.
  on('command.run', async ($, e, next) => {
    const workflow = workflowOf(e.command)
    if (workflow !== null) await noteActivity($, { workflow, state: 'running' })
    return next(e)
  }).catch(($, e, next) => next(e))

  // An agent's turns only refresh the list of running agents; the main loop's say whose move it is.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await noteActivity($, { state: 'running' })
    else await scheduleRefresh($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await noteActivity($, { state: e.reason === 'answer' ? 'waiting' : 'stopped' })
    else await scheduleRefresh($)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Observe only after the tool ran; never delay or change the call itself.
  on('tool.call', async ($, e, next) => {
    const isQuestion = e.tool === 'AskUserQuestion' && e.agentId === undefined
    if (isQuestion) await noteActivity($, { state: 'asking' })
    const workflow = e.tool === 'Skill' && e.agentId === undefined ? workflowOf(e.skill) : null
    if (workflow !== null) await noteActivity($, { workflow, state: 'running' })
    const ran = await next(e)
    if (isQuestion) await noteActivity($, { state: 'running' })
    if (!OBSERVED.has(String(e.tool)) || ran.deny !== undefined) return ran
    try {
      await observe($, e, ran)
    } catch {
      // observing is best effort
    }
    await scheduleRefresh($)
    return ran
  }).catch(($, e, next) => next(e))

  // The person's close mark or key closes the pane too: stop the age ticker with it.
  on('ui.close', { id: PANE }, ($, e, next) => {
    stopTicker()
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => drawPane($, e, () => refresh($)))
}
