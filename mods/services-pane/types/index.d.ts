export type DependsOn = { service: string; reason?: string }
export type PlanTask = { id: string; title: string; files: string[] }
export type PlanInfo = {
  status: 'active' | 'completed' | null
  services: Record<string, DependsOn[]> | null
  tasks: PlanTask[]
}
export type FileChange = { path: string; added: number; removed: number; isNew: boolean }
export type TestRun = { passed: boolean; summary: string; at: number }
/** A phase of the work, by the command or skill that starts it. */
export type Workflow = 'brainstorm' | 'plan' | 'work' | 'review' | 'finish'
export type Activity = {
  /** The last workflow started in this session. */
  workflow: Workflow | null
  /** `waiting`: the turn ended; `asking`: a question is open; `stopped`: interrupted or failed. */
  state: 'running' | 'waiting' | 'asking' | 'stopped'
}
export type RunningAgent = { id: string; description: string; startedAt: number }
export type ServiceRow = {
  /** The service's path from the repo root, such as `orders` or `services/billing`. */
  name: string
  kind: 'service' | 'lib'
  description: string | null
  /** The Python version as pyproject.toml writes it, such as `>=3.12`. */
  python: string | null
  technologies: string[]
  /** Services it needs, from pyproject.toml and the plan; `reason` is the plan's. */
  dependsOn: DependsOn[]
  usedBy: string[]
  /** Who may review it; null when no py-micro-superpowers.local.md applies. */
  reviewers: string[] | null
  /** Reviewers its technologies call for that its roster lacks. */
  missingReviewers: string[]
  inPlan: boolean
  planPath: string | null
  wave: number | null
  waitingOn: string[]
  tasks: PlanTask[]
  done: number
  /** Task ids the ledger marks complete (all tasks once the plan is completed). */
  doneTasks: string[]
  total: number
  isDone: boolean
  /** The task an executor took up and has not completed; `at` is when. */
  currentTask: { id: string; title: string; at: number } | null
  /** Every task is complete and the executor's workspace is still there: it is reviewing the whole. */
  isInFinalReview: boolean
  /** The per-service plan file's mtime; null without one. */
  planChangedAt: number | null
  /** null = git unavailable */
  changes: FileChange[] | null
  outOfScope: boolean
  /** Newest mtime among the service's changed files; null when none or unknown. */
  lastChangeAt: number | null
  todos: number
}
export type Snapshot = {
  checkout: string
  branch: string | null
  rootPlan: string | null
  rootStatus: 'active' | 'completed' | null
  plans: string[]
  /** The name `/workflows:work` is registered under, or null when it is not available. */
  workCommand: string | null
  /** The same for `/workflows:review`. */
  reviewCommand: string | null
  services: ServiceRow[]
  agents: RunningAgent[]
  refreshedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'services-pane': {
      snapshot: Shaped<Snapshot | null>
      selected: Shaped<string | null>
      pinnedPlan: Shaped<string | null>
      tests: Shaped<Record<string, TestRun>>
      edits: Shaped<Record<string, number>>
      activity: Shaped<Activity>
      /** Task ids seen complete, by per-service plan: the executor deletes its ledger before the plan is marked completed. */
      progress: Shaped<Record<string, string[]>>
      seenPlans: Shaped<string[] | null>
    }
  }
}
