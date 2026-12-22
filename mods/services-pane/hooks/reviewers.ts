/** Agent rows of skills/setup/references/legacy-names.md, plus python-lint (dropped in 4.4.0); null = removed. */
const LEGACY: Record<string, string | null> = {
  'data-integrity-guardian': 'migration-reviewer',
  'deployment-verification-agent': 'migration-reviewer',
  'bug-reproduction-validator': null,
  'agent-native-reviewer': null,
  'design-iterator': null,
  'design-implementation-reviewer': null,
  'python-lint': null,
}

/** The reviewer each technology calls for: skills/setup/references/stack-detection.md, "Agent computation". */
const REVIEWER_FOR: Record<string, string> = {
  Django: 'django-reviewer',
  DRF: 'django-drf-reviewer',
  'Django Ninja': 'django-reviewer',
  Celery: 'django-celery-reviewer',
  FastAPI: 'fastapi-reviewer',
  PostgreSQL: 'postgresql-reviewer',
  PostGIS: 'postgis-reviewer',
}

export const MIGRATION = 'migration-reviewer'
/** `/workflows:review` runs it on any code change, listed or not. */
const ALWAYS = 'code-simplicity-reviewer'

/** The reviewers a `py-micro-superpowers.local.md` leads to, as `/workflows:review` reads it. */
export const parseReviewers = (localMd: string): string[] => {
  const lines = localMd.split(/\r?\n/)
  const names: string[] = []
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
    const front = lines.slice(1, end === -1 ? undefined : end)
    const at = front.findIndex(l => /^review_agents:/.test(l))
    if (at !== -1) {
      let block = (front[at] ?? '').replace(/^review_agents:/, '').replace(/\s#.*$/, '')
      for (const line of front.slice(at + 1)) {
        if (/^[^\s\-\]]/.test(line)) break
        block += `\n${line.replace(/\s#.*$/, '')}`
      }
      names.push(...(block.match(/[A-Za-z0-9][\w-]*/g) ?? []))
    }
  }
  const current = names.flatMap(n => {
    const now = Object.hasOwn(LEGACY, n) ? LEGACY[n] : n
    return now ? [now] : []
  })
  return [...new Set([...current, ALWAYS])]
}

/** Reviewers the technologies call for that the roster lacks. */
export const missingReviewers = (technologies: string[], roster: string[]): string[] => [
  ...new Set(
    technologies.flatMap(t => {
      const wanted = REVIEWER_FOR[t]
      return wanted === undefined || roster.includes(wanted) ? [] : [wanted]
    }),
  ),
]

/** Reviewers in every roster, in the first one's order. */
export const sharedReviewers = (rosters: string[][]): string[] =>
  (rosters[0] ?? []).filter(r => rosters.every(roster => roster.includes(r)))

/** `fastapi-reviewer` → `fastapi`. */
export const shortReviewer = (name: string): string => name.replace(/-reviewer$/, '')
