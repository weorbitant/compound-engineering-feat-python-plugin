import type { Activity, ServiceRow, Snapshot, Workflow } from '../types/index'

/** Skills and commands that start a phase of the work. */
const WORKFLOWS: Record<string, Workflow> = {
  'workflows:brainstorm': 'brainstorm',
  'workflows:plan': 'plan',
  'workflows:work': 'work',
  'workflows:review': 'review',
  'superpowers:finishing-a-development-branch': 'finish',
}

/** The phase `name` starts, bare or as registered (`py-micro-superpowers:workflows:workflows:plan`); null for others. */
export const workflowOf = (name: string): Workflow | null =>
  Object.entries(WORKFLOWS).find(([known]) => name === known || name.endsWith(`:${known}`))?.[1] ?? null

/** The task id in a brief's file name, as both executors write it (`task-2-brief.md`); null for other files. */
export const briefTask = (file: string): string | null => /^task-(.+)-brief\.md$/.exec(file)?.[1] ?? null

export const hasAllTasksDone = (row: ServiceRow): boolean => row.isDone || (row.total > 0 && row.done === row.total)

/** The service whose task was taken up last, else the one in its final review. */
export const currentService = (snap: Snapshot): ServiceRow | null => {
  let current: ServiceRow | null = null
  for (const row of snap.services) {
    if (row.currentTask !== null && row.currentTask.at >= (current?.currentTask?.at ?? 0)) current = row
  }
  return current ?? snap.services.find(r => r.isInFinalReview) ?? null
}

/** The planned service that comes after the current one: the first that has not started. */
export const nextService = (snap: Snapshot): ServiceRow | null => {
  const current = currentService(snap)
  return snap.services.find(r => r.inPlan && r !== current && !hasAllTasksDone(r) && r.done === 0) ?? null
}

/** `running` also covers agents that go on after the turn that started them ended. */
export const stateNow = (activity: Activity, snap: Snapshot): Activity['state'] =>
  activity.state !== 'asking' && snap.agents.length > 0 ? 'running' : activity.state

/** What is going on, in a few words; null when no workflow was seen and no task is open. */
export const stageLabel = (activity: Activity, snap: Snapshot): string | null => {
  const planned = snap.services.filter(r => r.inPlan)
  if (snap.rootStatus === 'completed' && activity.workflow === 'work') return '🎉 Shipped'
  if (activity.workflow === 'brainstorm') return '💡 Brainstorming'
  if (activity.workflow === 'plan') return '📋 Planning'
  if (activity.workflow === 'review') return '🔍 Reviewing'
  if (activity.workflow === 'finish') return '🚢 Finishing the branch'
  const current = currentService(snap)
  if (current !== null) return current.currentTask === null ? '🔎 Final review' : '🔨 Building'
  if (activity.workflow === null) return null
  if (planned.length > 0 && planned.every(r => r.isDone)) return '🚢 Ready to ship'
  return planned.length > 0 && planned.every(hasAllTasksDone) ? '🚦 Quality gate' : '🔨 Working'
}
