import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Activity, Snapshot, TestRun } from '../types/index'

// The engine's scan lists state only from atoms written in the file that reads or
// writes them, so every state access goes through this file.
// Bump a tag when its value's shape changes: it declines what older code stored.
const snapshot = atom({ plugin: 'services-pane', key: 'snapshot' } as const, null, { shape: 'snapshot-4' })
const selected = atom({ plugin: 'services-pane', key: 'selected' } as const, null, { shape: 'selected-1' })
const pinnedPlan = atom({ plugin: 'services-pane', key: 'pinnedPlan' } as const, null, { shape: 'pinned-1' })
const tests = atom({ plugin: 'services-pane', key: 'tests' } as const, {}, { shape: 'tests-1' })
const edits = atom({ plugin: 'services-pane', key: 'edits' } as const, {}, { shape: 'edits-1' })
const activity = atom({ plugin: 'services-pane', key: 'activity' } as const, { workflow: null, state: 'waiting' }, { shape: 'activity-1' })
const progress = atom({ plugin: 'services-pane', key: 'progress' } as const, {}, { shape: 'progress-1' })
const seenPlans = atom({ plugin: 'services-pane', key: 'seenPlans' } as const, null, { shape: 'seen-1' })

export async function readSnapshot($: EngineInterface): Promise<Snapshot | null> {
  return read($, snapshot)
}

export async function writeSnapshot($: EngineInterface, value: Snapshot): Promise<void> {
  await update($, snapshot, () => value)
}

export async function readSelected($: EngineInterface): Promise<string | null> {
  return read($, selected)
}

/** Opens a service's details; null closes them. */
export async function select($: EngineInterface, service: string | null): Promise<void> {
  await update($, selected, () => service)
}

export async function readPinnedPlan($: EngineInterface): Promise<string | null> {
  return read($, pinnedPlan)
}

export async function pinPlan($: EngineInterface, plan: string | null): Promise<void> {
  await update($, pinnedPlan, () => plan)
}

export async function readTests($: EngineInterface): Promise<Record<string, TestRun>> {
  return read($, tests)
}

export async function recordTest($: EngineInterface, service: string, run: TestRun): Promise<void> {
  await update($, tests, runs => ({ ...runs, [service]: run }))
}

export async function readEdits($: EngineInterface): Promise<Record<string, number>> {
  return read($, edits)
}

export async function recordEdit($: EngineInterface, service: string, at: number): Promise<void> {
  await update($, edits, times => ({ ...times, [service]: at }))
}

/** Root plans already known in this session; null before the first snapshot. */
export async function readSeenPlans($: EngineInterface): Promise<string[] | null> {
  return read($, seenPlans)
}

export async function writeSeenPlans($: EngineInterface, plans: string[]): Promise<void> {
  await update($, seenPlans, () => plans)
}

export async function readActivity($: EngineInterface): Promise<Activity> {
  return read($, activity)
}

export async function recordActivity($: EngineInterface, change: Partial<Activity>): Promise<void> {
  await update($, activity, was => ({ ...was, ...change }))
}

export async function readProgress($: EngineInterface): Promise<Record<string, string[]>> {
  return read($, progress)
}

export async function recordProgress($: EngineInterface, plan: string, tasks: string[]): Promise<void> {
  await update($, progress, all => ({ ...all, [plan]: tasks }))
}
