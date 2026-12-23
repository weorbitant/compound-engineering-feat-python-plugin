import { expect, test } from 'claude-code/testing'
import { firstProse, parsePyproject, pythonLabel, technologiesOf } from '../hooks/pyproject'
import { missingReviewers, parseReviewers, sharedReviewers } from '../hooks/reviewers'
import { matchesGlob, resolveService, serviceForPath } from '../hooks/services'

test('parsePyproject reads PEP 621 metadata, extras, markers and comments', async () => {
  const p = parsePyproject(
    [
      '[project] # main',
      'name = "Orders_API"',
      "description = 'Orders # and more'",
      'requires-python = ">=3.12,<4"',
      'dependencies = [',
      '  "psycopg[binary]>=3", # driver',
      `  "fastapi>=0.115; python_version >= '3.12'",`,
      ']',
      '[project.optional-dependencies]',
      'dev = ["celery"]',
    ].join('\n'),
  )
  expect(p).toEqual({
    name: 'orders-api',
    description: 'Orders # and more',
    python: '>=3.12,<4',
    dependencies: ['psycopg', 'fastapi'],
    workspace: null,
  })
  expect(technologiesOf(p.dependencies)).toEqual(['FastAPI', 'PostgreSQL'])
})

test('parsePyproject reads poetry metadata', async () => {
  const p = parsePyproject(
    '[tool.poetry]\nname = "x"\n[tool.poetry.dependencies]\npython = "^3.12"\ndjango = { version = "^5", extras = ["bcrypt"] }\n',
  )
  expect(p.python).toBe('^3.12')
  expect(p.dependencies).toEqual(['django'])
})

test('labels', async () => {
  expect(pythonLabel('>=3.12,<4')).toBe('py≥3.12')
  expect(pythonLabel('^3.12')).toBe('py^3.12')
  expect(firstProse('# Orders\n\n[![ci](x)](y)\n\nTakes orders.\n')).toBe('Takes orders.')
})

test('parseReviewers reads both list forms, maps old names and adds the simplicity reviewer', async () => {
  expect(parseReviewers('---\nreview_agents: [data-integrity-guardian, python-lint, migration-reviewer]\n---\n')).toEqual([
    'migration-reviewer',
    'code-simplicity-reviewer',
  ])
  expect(
    parseReviewers('---\nreview_agents:\n  - a-reviewer # why\n- code-simplicity-reviewer\nworkflow_skills:\n  plan: [x]\n---\n'),
  ).toEqual(['a-reviewer', 'code-simplicity-reviewer'])
  expect(parseReviewers('# no frontmatter')).toEqual(['code-simplicity-reviewer'])
})

test('missing and shared reviewers', async () => {
  expect(missingReviewers(['Django', 'Django Ninja', 'Redis'], [])).toEqual(['django-reviewer'])
  expect(missingReviewers(['FastAPI'], ['fastapi-reviewer'])).toEqual([])
  expect(sharedReviewers([['a', 'b'], ['b', 'c']])).toEqual(['b'])
  expect(sharedReviewers([])).toEqual([])
})

test('paths map to the nearest service', async () => {
  const services = ['services/billing', 'services/billing/worker', 'orders']
  expect(serviceForPath('./services/billing/worker/x.py', services)).toBe('services/billing/worker')
  expect(serviceForPath('orders-old/x.py', services)).toBeNull()
  expect(resolveService('./orders/', services)).toBe('orders')
  expect(resolveService('billing', services)).toBe('services/billing')
  expect(resolveService('api', ['a/api', 'b/api'])).toBe('api')
})

test('globs match whole paths', async () => {
  expect(matchesGlob('packages/a', 'packages/*')).toBe(true)
  expect(matchesGlob('packages/a/b', 'packages/*')).toBe(false)
  expect(matchesGlob('packages/a/b', './packages/**')).toBe(true)
  expect(matchesGlob('packages/a.b', 'packages/a?b')).toBe(true)
})
