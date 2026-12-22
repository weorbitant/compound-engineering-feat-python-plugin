/** `./services/billing/` → `services/billing`. */
export const cleanPath = (path: string): string => path.trim().replace(/^(\.\/)+/, '').replace(/\/+$/, '')

export const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

export const isLib = (service: string): boolean => basename(service).startsWith('lib-')

/** The service a repo-relative path falls in: its nearest ancestor that is one, or null. */
export const serviceForPath = (path: string, services: string[]): string | null => {
  const clean = cleanPath(path)
  let found: string | null = null
  for (const s of services) {
    if ((clean === s || clean.startsWith(`${s}/`)) && (found === null || s.length > found.length)) found = s
  }
  return found
}

/** The discovered service a plan's key means: its path, or its last folder when only one has it. */
export const resolveService = (key: string, services: string[]): string => {
  const clean = cleanPath(key)
  if (services.includes(clean)) return clean
  const named = services.filter(s => basename(s) === clean)
  return named.length === 1 && named[0] !== undefined ? named[0] : clean
}

/** The workflow's own documents (specs and plans) in a service: never a change to the service. */
export const isWorkflowDoc = (service: string, path: string): boolean =>
  path.startsWith(`${service}/docs/superpowers/`)

export const segmentMatches = (segment: string, pattern: string): boolean =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.')}$`,
  ).test(segment)

/** Matches a whole path against a glob, one segment at a time; `**` spans any number of them. */
export const matchesGlob = (path: string, glob: string): boolean => {
  const match = (p: string[], g: string[]): boolean => {
    const [head, ...rest] = g
    if (head === undefined) return p.length === 0
    if (head === '**') return match(p, rest) || (p.length > 0 && match(p.slice(1), g))
    const [first, ...others] = p
    return first !== undefined && segmentMatches(first, head) && match(others, rest)
  }
  return match(cleanPath(path).split('/'), cleanPath(glob).split('/'))
}
