import type { EngineInterface } from 'claude-code'

import type { DependsOn, FileChange, PlanInfo, PlanTask, RunningAgent, ServiceRow, Snapshot } from '../types/index'
import { groupByService, outOfScope, parseNumstat, parseWorktrees } from './git'
import { completedTasks, matchWorkspace } from './ledger'
import { briefTask } from './now'
import { parsePlan, rankPlans, servicePlanPath } from './plan'
import { firstProse, normalizeName, parsePyproject, technologiesOf } from './pyproject'
import { missingReviewers, parseReviewers } from './reviewers'
import { basename, cleanPath, isLib, matchesGlob, resolveService, segmentMatches } from './services'
import { readPinnedPlan, readProgress, recordProgress } from './state'
import { computeWaves, waitingOn } from './waves'

const PLANS_DIR = 'docs/superpowers/plans'
const SDD_DIR = '.superpowers/sdd'
const CONFIG = 'py-micro-superpowers.local.md'

async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

async function list($: EngineInterface, path: string) {
  try {
    return await $.fs.list(path)
  } catch {
    return []
  }
}

/** Runs a read-only git command; null on a non-zero exit or when git cannot run. */
async function git($: EngineInterface, cwd: string, ...args: string[]): Promise<string | null> {
  try {
    const r = await $.process.run(['git', ...args], { cwd })
    return r.exitCode === 0 ? r.stdout : null
  } catch {
    return null
  }
}

const SKIPPED_DIRS = new Set(['node_modules', '__pycache__'])
/** How deep a `**` in a workspace glob is followed. */
const MAX_GLOB_DEPTH = 6

async function subfolders($: EngineInterface, path: string): Promise<string[]> {
  return (await list($, path))
    .filter(e => e.kind === 'dir' && !e.name.startsWith('.') && !SKIPPED_DIRS.has(e.name))
    .map(e => e.name)
}

/** Folders under `cwd` that match `glob`, repo-relative. */
async function expandGlob($: EngineInterface, cwd: string, glob: string): Promise<string[]> {
  const found: string[] = []
  const walk = async (dir: string, segments: string[], depth: number): Promise<void> => {
    const [head, ...rest] = segments
    if (head === undefined) {
      if (dir !== '') found.push(dir)
      return
    }
    if (head === '**') await walk(dir, rest, depth)
    if (head === '**' && depth >= MAX_GLOB_DEPTH) return
    for (const name of await subfolders($, dir === '' ? cwd : `${cwd}/${dir}`)) {
      if (head !== '**' && !segmentMatches(name, head)) continue
      await walk(dir === '' ? name : `${dir}/${name}`, head === '**' ? segments : rest, depth + 1)
    }
  }
  await walk('', cleanPath(glob).split('/'), 0)
  return found
}

/** Services by path, as skills/microservice-focus/references/service-discovery.md finds them. */
async function discoverServices($: EngineInterface, cwd: string): Promise<string[]> {
  const withPyproject = async (globs: string[], exclude: string[]): Promise<string[]> => {
    const found = new Set<string>()
    for (const glob of globs) {
      for (const dir of await expandGlob($, cwd, glob)) {
        if (found.has(dir) || exclude.some(x => matchesGlob(dir, x))) continue
        try {
          if (await $.fs.exists(`${cwd}/${dir}/pyproject.toml`)) found.add(dir)
        } catch {
          // unreadable folder: not a service
        }
      }
    }
    return [...found].sort()
  }
  const root = await readText($, `${cwd}/pyproject.toml`)
  const workspace = root === null ? null : parsePyproject(root).workspace
  if (workspace !== null) {
    const members = await withPyproject(workspace.members, workspace.exclude)
    if (members.length > 0) return members
  }
  return withPyproject(['*', 'services/*'], [])
}

type Identity = Pick<
  ServiceRow,
  'kind' | 'description' | 'python' | 'technologies' | 'reviewers' | 'missingReviewers'
> & { packageName: string | null; dependencies: string[] }

/** What a service is and who may review it, from its own files in the watched checkout, else in `cwd`. */
async function identify($: EngineInterface, checkout: string, cwd: string, name: string): Promise<Identity> {
  const readEither = async (path: string) =>
    (await readText($, `${checkout}/${path}`)) ?? (checkout === cwd ? null : await readText($, `${cwd}/${path}`))
  const project = parsePyproject((await readEither(`${name}/pyproject.toml`)) ?? '')
  const technologies = technologiesOf(project.dependencies)
  const config = (await readEither(`${name}/${CONFIG}`)) ?? (await readEither(CONFIG))
  const reviewers = config === null ? null : parseReviewers(config)
  const readme = project.description === null ? await readEither(`${name}/README.md`) : null
  return {
    kind: isLib(name) ? 'lib' : 'service',
    description: project.description ?? (readme === null ? null : firstProse(readme)),
    python: project.python,
    technologies,
    reviewers,
    missingReviewers: reviewers === null ? [] : missingReviewers(technologies, reviewers),
    packageName: project.name,
    dependencies: project.dependencies,
  }
}

/** Each service's needs: the other services its pyproject.toml lists, then any the plan adds, with the plan's reasons. */
const linkServices = (
  identities: Record<string, Identity>,
  planServices: Record<string, DependsOn[]> | null,
): Record<string, DependsOn[]> => {
  const names = Object.keys(identities)
  const links: Record<string, DependsOn[]> = {}
  for (const name of names) {
    const wanted = identities[name]?.dependencies ?? []
    const planned = planServices?.[name] ?? []
    const inCode = names.filter(
      other =>
        other !== name && wanted.includes(identities[other]?.packageName ?? normalizeName(basename(other))),
    )
    links[name] = [
      ...inCode.map(service => planned.find(d => d.service === service) ?? { service }),
      ...planned.filter(d => !inCode.includes(d.service)),
    ]
  }
  return links
}

/** The plan's `services:` with every name resolved to a discovered service's path. */
const resolvePlan = (services: Record<string, DependsOn[]>, discovered: string[]): Record<string, DependsOn[]> =>
  Object.fromEntries(
    Object.entries(services).map(([key, deps]) => [
      resolveService(key, discovered),
      deps.map(d => ({ ...d, service: resolveService(d.service, discovered) })),
    ]),
  )

async function readRootPlans($: EngineInterface, cwd: string) {
  const out: { path: string; mtimeMs: number; info: PlanInfo }[] = []
  for (const entry of await list($, `${cwd}/${PLANS_DIR}`)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue
    const path = `${PLANS_DIR}/${entry.name}`
    const text = await readText($, `${cwd}/${path}`)
    if (text !== null) out.push({ path, mtimeMs: entry.mtimeMs, info: parsePlan(text) })
  }
  return out
}

/** Every `.superpowers/sdd/<dir>/plan-path` marker under `root`. */
async function readMarkers($: EngineInterface, root: string) {
  const markers: { dir: string; planPath: string }[] = []
  for (const entry of await list($, `${root}/${SDD_DIR}`)) {
    if (entry.kind !== 'dir') continue
    const planPath = await readText($, `${root}/${SDD_DIR}/${entry.name}/plan-path`)
    if (planPath !== null) markers.push({ dir: entry.name, planPath: planPath.trim() })
  }
  return markers
}

/** The worktree whose ledger names one of `plans`, else `cwd`. */
async function watchedCheckout($: EngineInterface, cwd: string, plans: string[]): Promise<string> {
  if (plans.length === 0) return cwd
  const porcelain = await git($, cwd, 'worktree', 'list', '--porcelain')
  const worktrees = porcelain === null ? [cwd] : parseWorktrees(porcelain)
  for (const wt of worktrees) {
    const markers = await readMarkers($, wt)
    if (markers.some(m => plans.includes(m.planPath))) return wt
  }
  return cwd
}

/** Committed-since-base plus uncommitted and untracked changes; null when git cannot say. */
async function actualChanges($: EngineInterface, checkout: string): Promise<FileChange[] | null> {
  let base: string | null = null
  for (const ref of ['origin/HEAD', 'main', 'master']) {
    base = (await git($, checkout, 'merge-base', 'HEAD', ref))?.trim() || null
    if (base !== null) break
  }
  if (base === null) return null
  const diff = await git($, checkout, 'diff', '--numstat', '--no-renames', base)
  const untracked = await git($, checkout, 'ls-files', '--others', '--exclude-standard')
  if (diff === null || untracked === null) return null
  const fresh = untracked
    .split('\n')
    .filter(p => p.trim() !== '')
    .map(path => ({ path, added: 0, removed: 0, isNew: true }))
  return [...parseNumstat(diff), ...fresh]
}

async function countTodos($: EngineInterface, checkout: string): Promise<string[]> {
  const texts: string[] = []
  for (const entry of await list($, `${checkout}/todos`)) {
    if (entry.kind !== 'file' || !/-pending-.*\.md$/.test(entry.name)) continue
    const text = await readText($, `${checkout}/todos/${entry.name}`)
    if (text !== null) texts.push(text)
  }
  return texts
}

/** Newest mtime among `changes` in `checkout`; null when none can be read. */
async function newestMtime($: EngineInterface, checkout: string, changes: { path: string }[]): Promise<number | null> {
  let newest: number | null = null
  for (const c of changes) {
    try {
      const { mtimeMs } = await $.fs.stat(`${checkout}/${c.path}`)
      if (newest === null || mtimeMs > newest) newest = mtimeMs
    } catch {
      // deleted or unreadable: it has no mtime to offer
    }
  }
  return newest
}

/** The name `command` is registered under (bare, else plugin-prefixed), or null. */
async function findCommand($: EngineInterface, command: string): Promise<string | null> {
  try {
    const names = (await $.command.list()).map(c => c.name)
    return names.find(n => n === command) ?? names.find(n => n.endsWith(`:${command}`)) ?? null
  } catch {
    return null
  }
}

/** The open task of an executor's workspace: the one with the newest brief that the ledger does not mark complete. */
async function openTask(
  $: EngineInterface,
  workspace: string,
  tasks: PlanTask[],
  done: string[],
): Promise<ServiceRow['currentTask']> {
  let current: ServiceRow['currentTask'] = null
  for (const entry of await list($, workspace)) {
    const id = briefTask(entry.name)
    const task = tasks.find(t => t.id === id)
    if (task === undefined || done.includes(task.id)) continue
    if (current === null || entry.mtimeMs > current.at) current = { id: task.id, title: task.title, at: entry.mtimeMs }
  }
  return current
}

/** Agents at work now, oldest first, without the ones another mod started. */
async function runningAgents($: EngineInterface): Promise<RunningAgent[]> {
  try {
    return (await $.agent.list())
      .filter(a => a.status === 'running' && a.spawnedBy === undefined)
      .map(a => ({ id: a.id, description: a.description, startedAt: a.startTime }))
      .sort((a, b) => a.startedAt - b.startedAt)
  } catch {
    return []
  }
}

/** Relative path from `from` to `to`, both absolute; `.` when equal. */
export const relativePath = (from: string, to: string): string => {
  const a = from.split('/').filter(Boolean)
  const b = to.split('/').filter(Boolean)
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  const parts = [...a.slice(i).map(() => '..'), ...b.slice(i)]
  return parts.length === 0 ? '.' : parts.join('/')
}

/** `rel` (as `relativePath` wrote it) resolved against the absolute `base`. */
export const resolvePath = (base: string, rel: string): string => {
  const parts = base.split('/').filter(Boolean)
  for (const seg of rel.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.' && seg !== '') parts.push(seg)
  }
  return `/${parts.join('/')}`
}

export async function buildSnapshot($: EngineInterface, cwd: string): Promise<Snapshot> {
  const discovered = await discoverServices($, cwd)
  const candidates = await readRootPlans($, cwd)
  const plans = rankPlans(candidates)
  const pinned = await readPinnedPlan($)
  const rootPlan = pinned !== null && plans.includes(pinned) ? pinned : (plans[0] ?? null)
  const rootInfo = candidates.find(c => c.path === rootPlan)?.info ?? null
  const planServices = rootInfo?.services ? resolvePlan(rootInfo.services, discovered) : null
  const planNames = planServices === null ? [] : Object.keys(planServices)

  const watchedPlans = rootPlan === null ? [] : [rootPlan, ...planNames.map(s => servicePlanPath(s, rootPlan))]
  const checkout = await watchedCheckout($, cwd, watchedPlans)
  const branch = (await git($, checkout, 'rev-parse', '--abbrev-ref', 'HEAD'))?.trim() || null
  const changes = discovered.length === 0 ? null : await actualChanges($, checkout)
  const groups = changes === null ? null : groupByService(changes, discovered)
  const markers = await readMarkers($, checkout)
  const todoTexts = await countTodos($, checkout)
  const waves = planServices === null ? {} : computeWaves(planServices)

  const names = [...new Set([...planNames, ...discovered])]
  const identities: Record<string, Identity> = {}
  for (const name of discovered.length === 0 ? [] : names) identities[name] = await identify($, checkout, cwd, name)
  const links = linkServices(identities, planServices)

  const remembered = await readProgress($)

  const rowFor = async (name: string): Promise<ServiceRow> => {
    const inPlan = planNames.includes(name)
    let planPath: string | null = null
    let info: PlanInfo | null = null
    if (inPlan && rootPlan !== null) {
      const path = servicePlanPath(name, rootPlan)
      const text = (await readText($, `${checkout}/${path}`)) ?? (await readText($, `${cwd}/${path}`))
      if (text !== null) {
        planPath = path
        info = parsePlan(text)
      }
    }
    const tasks = info?.tasks ?? []
    const isDone = info?.status === 'completed'
    const workspace = planPath === null ? null : matchWorkspace(markers, planPath)
    const workspacePath = workspace === null ? null : `${checkout}/${SDD_DIR}/${workspace}`
    const ledger = workspacePath === null ? null : await readText($, `${workspacePath}/progress.md`)
    const ids = tasks.map(t => t.id)
    const logged = ledger === null ? null : completedTasks(ledger)
    const before = planPath === null ? [] : (remembered[planPath] ?? [])
    const doneTasks = isDone ? ids : ids.filter(id => (logged === null ? before.includes(id) : logged.has(id)))
    if (planPath !== null && logged !== null && doneTasks.join() !== before.join()) {
      await recordProgress($, planPath, doneTasks)
    }
    const isOpen = workspacePath !== null && !isDone
    const changed = groups === null ? null : (groups[name] ?? [])
    const { packageName: _package, dependencies: _dependencies, ...identity } =
      identities[name] ?? (await identify($, checkout, cwd, name))
    return {
      name,
      ...identity,
      dependsOn: links[name] ?? [],
      usedBy: names.filter(other => links[other]?.some(d => d.service === name)),
      inPlan,
      planPath,
      wave: inPlan && Object.hasOwn(waves, name) ? waves[name] : null,
      waitingOn: [],
      tasks,
      done: doneTasks.length,
      doneTasks,
      total: tasks.length,
      isDone,
      currentTask: isOpen ? await openTask($, workspacePath, tasks, doneTasks) : null,
      isInFinalReview: isOpen && ids.length > 0 && doneTasks.length === ids.length,
      planChangedAt: planPath === null ? null : await newestMtime($, checkout, [{ path: planPath }]),
      changes: changed,
      outOfScope:
        groups !== null && Object.hasOwn(groups, name) && outOfScope(name, discovered, planServices === null ? null : planNames),
      lastChangeAt: changed === null ? null : await newestMtime($, checkout, changed),
      todos: todoTexts.filter(t => t.includes(`${name}/`)).length,
    }
  }

  const services: ServiceRow[] = []
  if (discovered.length > 0) {
    const planned = [...planNames].sort((a, b) => (waves[a] ?? 0) - (waves[b] ?? 0))
    for (const name of planned) services.push(await rowFor(name))
    for (const name of discovered) if (!planNames.includes(name)) services.push(await rowFor(name))
    if (planServices !== null) {
      const done = new Set(services.filter(r => r.isDone).map(r => r.name))
      for (const row of services) if (row.inPlan) row.waitingOn = waitingOn(row.name, planServices, s => done.has(s))
    }
  }

  return {
    checkout: relativePath(cwd, checkout),
    branch,
    rootPlan,
    rootStatus: rootInfo?.status ?? null,
    plans,
    workCommand: await findCommand($, 'workflows:work'),
    reviewCommand: await findCommand($, 'workflows:review'),
    services,
    agents: await runningAgents($),
    refreshedAt: await $.clock.now(),
  }
}
