/** What the pane needs from a pyproject.toml. Names are normalized (PEP 503). */
export type Pyproject = {
  name: string | null
  description: string | null
  python: string | null
  dependencies: string[]
  /** uv workspace globs; null when the file declares no workspace. */
  workspace: { members: string[]; exclude: string[] } | null
}

type Sections = Record<string, Record<string, string>>

export const normalizeName = (name: string): string => name.trim().toLowerCase().replace(/[-_.]+/g, '-')

/** The line without its comment, and how many brackets it leaves open; both ignore quoted text. */
const scanLine = (line: string): { text: string; depth: number } => {
  let quote = ''
  let depth = 0
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i)
    if (quote !== '') {
      if (c === '\\' && quote === '"') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '#') return { text: line.slice(0, i), depth }
    else if (c === '[' || c === '{') depth++
    else if (c === ']' || c === '}') depth--
  }
  return { text: line, depth }
}

/** Raw values by section and key: enough TOML for pyproject metadata, not a full parser. */
const readSections = (toml: string): Sections => {
  const sections: Sections = {}
  let current: Record<string, string> = {}
  const lines = toml.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const { text, depth } = scanLine(lines[i] ?? '')
    const header = /^\s*\[([^[\]]+)\]\s*$/.exec(text)
    if (header) {
      const name = (header[1] ?? '').replace(/["'\s]/g, '')
      current = sections[name] ??= {}
      continue
    }
    if (/^\s*\[\[/.test(text)) {
      current = {}
      continue
    }
    const pair = /^\s*("[^"]+"|'[^']+'|[\w.-]+)\s*=\s*(.*)$/.exec(text)
    if (!pair) continue
    let value = pair[2] ?? ''
    let open = depth
    while (open > 0 && i + 1 < lines.length) {
      const more = scanLine(lines[++i] ?? '')
      value += ` ${more.text}`
      open += more.depth
    }
    current[(pair[1] ?? '').replace(/["']/g, '')] = value.trim()
  }
  return sections
}

const stringsIn = (value: string | undefined): string[] =>
  [...(value ?? '').matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map(m => m[1] ?? m[2] ?? '')

const firstString = (value: string | undefined): string | null => stringsIn(value)[0]?.trim() || null

export const parsePyproject = (toml: string): Pyproject => {
  const s = readSections(toml)
  const project = s['project'] ?? {}
  const poetry = s['tool.poetry'] ?? {}
  const poetryDeps = s['tool.poetry.dependencies'] ?? {}
  const workspace = s['tool.uv.workspace']
  const name = firstString(project['name']) ?? firstString(poetry['name'])
  const required = stringsIn(project['dependencies']).map(d => /^\s*([\w.-]+)/.exec(d)?.[1] ?? '')
  const dependencies = [...required, ...Object.keys(poetryDeps)]
    .map(normalizeName)
    .filter(d => d !== '' && d !== 'python')
  return {
    name: name === null ? null : normalizeName(name),
    description: firstString(project['description']) ?? firstString(poetry['description']),
    python: firstString(project['requires-python']) ?? firstString(poetryDeps['python']),
    dependencies: [...new Set(dependencies)],
    workspace:
      workspace === undefined
        ? null
        : { members: stringsIn(workspace['members']), exclude: stringsIn(workspace['exclude']) },
  }
}

/** Most telling first: a row shows only the first few. */
const TECHNOLOGIES: [label: string, packages: string[]][] = [
  ['Django', ['django']],
  ['FastAPI', ['fastapi']],
  ['Flask', ['flask']],
  ['DRF', ['djangorestframework']],
  ['Django Ninja', ['django-ninja']],
  ['Celery', ['celery']],
  ['Channels', ['channels', 'django-channels']],
  ['SQLAlchemy', ['sqlalchemy']],
  ['PostGIS', ['geoalchemy2']],
  ['PostgreSQL', ['psycopg2', 'psycopg2-binary', 'psycopg', 'asyncpg']],
  ['Redis', ['redis']],
  ['Alembic', ['alembic']],
  ['Pydantic', ['pydantic']],
  ['HTTPX', ['httpx']],
]

export const technologiesOf = (dependencies: string[]): string[] =>
  TECHNOLOGIES.filter(([, packages]) => packages.some(p => dependencies.includes(p))).map(([label]) => label)

/** `>=3.12,<4` → `py≥3.12`; `^3.12` → `py^3.12`. */
export const pythonLabel = (spec: string): string =>
  `py${(spec.split(',')[0] ?? '').replace(/\s+/g, '').replace('>=', '≥')}`

/** The first line of prose in a README: no heading, badge, quote, list or HTML. */
export const firstProse = (markdown: string): string | null => {
  const line = markdown.split(/\r?\n/).find(l => /^[^\s#!<>[\-*|`=]/.test(l))
  return line === undefined ? null : line.trim().slice(0, 160)
}
