import type { FileChange, PlanTask, ServiceRow, TestRun } from '../types/index'

const CHANGING_MS = 2 * 60_000

/** When files in the service last changed, by an edit Claude made or any other means (mtime). */
export const changedAt = (row: ServiceRow, edits: Record<string, number>): number | undefined => {
  const times = [edits[row.name] ?? null, row.lastChangeAt].filter((t): t is number => t !== null)
  return times.length === 0 ? undefined : Math.max(...times)
}

export const hasChanges = (row: ServiceRow): boolean => row.changes !== null && row.changes.length > 0

/** True while Claude's last edit in the service is recent. */
export const isChangingNow = (row: ServiceRow, edits: Record<string, number>, now: number): boolean => {
  const at = edits[row.name]
  return at !== undefined && now - at < CHANGING_MS
}

/**
 * Dependencies, direct or not, that changed after the service was last checked: its last observed
 * test run, or its plan being marked completed (the quality gate passed). A planned service that is
 * not done is left out, as its own work ends in the gate.
 */
export const retestFor = (
  row: ServiceRow,
  rows: ServiceRow[],
  tests: Record<string, TestRun>,
  edits: Record<string, number>,
): string[] => {
  if (row.inPlan && !row.isDone) return []
  const checked = Math.max(tests[row.name]?.at ?? -1, row.isDone ? (row.planChangedAt ?? -1) : -1)
  const seen = new Set([row.name])
  const queue = row.dependsOn.map(d => d.service)
  const changed: string[] = []
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    if (seen.has(name)) continue
    seen.add(name)
    const dep = rows.find(r => r.name === name)
    if (dep === undefined) continue
    if (hasChanges(dep) && (changedAt(dep, edits) ?? 0) > checked) changed.push(name)
    queue.push(...dep.dependsOn.map(d => d.service))
  }
  return changed
}

/** A plan writes a file from the repo root or from the service folder. */
const isFile = (service: string, planned: string, path: string): boolean => {
  const clean = planned.replace(/^(\.\/)+/, '')
  return path === clean || path === `${service}/${clean}`
}

export const isTouched = (service: string, planned: string, changes: FileChange[]): boolean =>
  changes.some(c => isFile(service, planned, c.path))

/** Changed files no task names; none when the plan names no files at all. */
export const unplannedFiles = (service: string, tasks: PlanTask[], changes: FileChange[]): string[] => {
  const planned = tasks.flatMap(t => t.files)
  if (planned.length === 0) return []
  return changes.map(c => c.path).filter(path => !planned.some(p => isFile(service, p, path)))
}
