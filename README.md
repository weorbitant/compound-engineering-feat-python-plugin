<p align="center">
  <img src="docs/assets/banner.svg" alt="py-micro-superpowers — Superpowers for Python microservices" width="100%">
</p>

<h1 align="center">py-micro-superpowers</h1>

<p align="center"><strong>Superpowers for Python microservices.</strong></p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-5.0.0-6366f1" alt="Version 5.0.0"></a>
  <img src="https://img.shields.io/badge/agents-19-4b8bbe" alt="19 agents">
  <img src="https://img.shields.io/badge/commands-9-4b8bbe" alt="9 commands">
  <img src="https://img.shields.io/badge/skills-16-4b8bbe" alt="16 skills">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

A Claude Code plugin that gives Claude deep knowledge of the Python ecosystem — Django, FastAPI, pytest, Pydantic, Celery, PostgreSQL, PostGIS — and first-class support for multi-service monorepos. Built on Anthropic's [`superpowers`](https://github.com/obra/superpowers) plugin: superpowers owns the engineering process (brainstorm → plan → execute → review), this plugin supplies the Python domain expertise and microservice orchestration.

> Formerly `compound-engineering-feat-python`. Originally forked from [Compound Engineering Plugin](https://github.com/EveryInc/compound-engineering-plugin) by [Kieran Klaassen](https://github.com/kieranklaassen), fully rewritten for the Python ecosystem.

## What It Does

```
/workflows:brainstorm → /workflows:plan → /workflows:work → /workflows:review
```

Each step loads relevant skills (Django patterns, pytest conventions, PostgreSQL optimization…), spawns specialized review agents, and enforces quality gates — tests must pass, linting must be clean, pre-commit hooks must succeed — before anything ships.

```mermaid
flowchart LR
    B["/workflows:brainstorm"] -->|spec| P["/workflows:plan"]
    P -->|plan| W["/workflows:work"]
    W -->|branch + commits| R["/workflows:review"]
    R -->|findings| W
    S[superpowers plugin<br/>process primitives] -.-> B & P & W & R
    K[Python skills +<br/>review agents] -.-> B & P & W & R
```

For monorepos, every command detects your services (`*/pyproject.toml`), scopes work to the ones you pick, executes plans in dependency order, and propagates a `<focus_context>` block to every sub-agent so nested delegation never loses track of which service it is working on.

## Installation

Requires the `superpowers` plugin **v7.1.0 or later** (process primitives). The session-start check warns if it is missing or older. The official marketplace may still serve 7.0.x, so install it from the author's marketplace:

```
/plugin marketplace add obra/superpowers-marketplace
/plugin install superpowers@superpowers-marketplace
```

Already on `superpowers@claude-plugins-official` 7.0.x? Run `/plugin uninstall superpowers@claude-plugins-official` first, so the skills are not loaded twice.

Then add this repo as a marketplace and install:

```
/plugin marketplace add weorbitant/py-micro-superpowers
/plugin install py-micro-superpowers@py-micro-superpowers
```

To install from a local clone, use `/plugin marketplace add /path/to/checkout` instead.

## Quick Start

```bash
# Brainstorm a feature idea
/workflows:brainstorm add rate limiting to the payment API

# Plan the implementation
/workflows:plan add rate limiting with Redis sliding window

# Execute the plan
/workflows:work docs/superpowers/plans/2026-04-01-rate-limiting.md

# Review the changes
/workflows:review
```

Brainstorm specs land at `docs/superpowers/specs/`; plans at `docs/superpowers/plans/`.

## Core Workflow Commands

Commands use the `workflows:` prefix to avoid collisions with Claude Code built-ins (`/plan`, `/review`).

| Command | Purpose |
|---------|---------|
| `/workflows:brainstorm` | Explore requirements before planning (delegates to `superpowers:brainstorming`) |
| `/workflows:plan` | Generate implementation plans (delegates to `superpowers:writing-plans`) |
| `/workflows:work` | Execute a plan with Python quality gates, one executor run per per-service plan in wave order in a single workspace, then hand shipping to `superpowers:finishing-a-development-branch` (`--method subagent` → `superpowers:subagent-driven-development`, `--method native` → `superpowers:executing-plans`; `--no-ship` stops after the quality gate, before the PR) |
| `/workflows:review` | Dispatches the Python reviewer roster in parallel plus superpowers' baseline reviewer; findings use the `review-contract` format and are reported inline (inline by default; `--todos` opts in to todo files) |

Each workflow command:
- Loads project-specific skills from the `py-micro-superpowers.local.md` configuration
- Auto-detects multi-service monorepos and adjusts behavior accordingly
- Propagates service context to all sub-agents to prevent focus loss
- Accepts `--non-interactive` (all four commands): never asks questions (brainstorm takes the description as the full intent and records its own calls in the spec); without `--services` it focuses every discovered service. `--services` alone only skips the service prompt

## Utility Commands

| Command | Description |
|---------|-------------|
| `/deepen-plan` | Enrich a plan with parallel research agents for each section |
| `/reproduce-bug` | Reproduce a bug as a failing pytest test |
| `/resolve-todos` | Resolve pending todo files under `todos/` in parallel |
| `/triage` | Triage and prioritize issues |
| `/report-bug` | Report a plugin bug |

## Agents (19)

Agents run as sub-processes during workflows, grouped by specialization. A 3-tier model strategy keeps cost proportional to stakes:

- **Opus** — high-stakes judgment: architecture, security, migrations, data integrity, performance
- **Sonnet** — domain review and research: framework reviewers, researchers
- **Haiku** — mechanical tasks: linting and type-checking

Reviewers work from baked-in checklists with PASS/FAIL code examples, backed by the plugin's skills for deep reference. When a finding hinges on version-specific library behavior they aren't certain of, they verify it against live docs through the bundled context7 MCP server rather than asserting from memory.

### Review

Plugin agents are dispatched as `py-micro-superpowers:<dir>:<name>` (for example `py-micro-superpowers:review:python-quality-reviewer`); roster entries in `review_agents` stay bare names.

> `python-lint` runs in `/workflows:work`'s quality gate and is no longer part of `/workflows:review`. Review and research agents are read-only.

| Agent | Model | Focus |
|-------|-------|-------|
| `python-quality-reviewer` | sonnet | Semantic typing, Pydantic v2, error handling, readability (mechanical style left to ruff) |
| `django-reviewer` | sonnet | Models, views, URLs, admin, signals, middleware, Ninja |
| `django-drf-reviewer` | sonnet | DRF serializers, viewsets, permissions, pagination |
| `django-celery-reviewer` | sonnet | Task design, idempotency, retry strategy, queue routing |
| `fastapi-reviewer` | sonnet | Routes, DI, async correctness, OpenAPI + SQLAlchemy data layer |
| `pytest-reviewer` | sonnet | Fixtures, isolation, assertions, mocking, async |
| `postgresql-reviewer` | sonnet | N+1 queries, indexing, query optimization, constraints, transactions, connection pooling |
| `postgis-reviewer` | sonnet | SRID consistency, spatial indexing, GeoDjango |
| `migration-reviewer` | opus | Migration safety, backfills, schema drift, deploy Go/No-Go and service order (Django + Alembic) |
| `architecture-strategist` | opus | Architectural integrity, patterns, anti-patterns, duplication |
| `performance-oracle` | opus | Algorithmic complexity, async runtime, memory, caching |
| `security-sentinel` | opus | Security audits, PII handling, OWASP compliance |
| `code-simplicity-reviewer` | sonnet | Final pass for simplicity and minimalism |

### Research

| Agent | Model | Focus |
|-------|-------|-------|
| `best-practices-researcher` | sonnet | Official docs, version constraints, community best practices |
| `git-history-analyzer` | sonnet | Git history and code evolution |
| `repo-research-analyst` | sonnet | Repository structure, service map, compose and CI, conventions |

### Workflow

| Agent | Model | Focus |
|-------|-------|-------|
| `python-lint` | haiku | ruff + mypy linting and type-checking |
| `pr-comment-resolver` | sonnet | PR comment resolution |
| `spec-flow-analyzer` | opus | User flow gap analysis |

## Skills (16)

Skills provide domain knowledge that agents and workflows load on demand — reference documentation, conventions, and patterns. Process primitives (brainstorming, planning, TDD, git worktrees, parallel agents) come from the `superpowers` plugin.

### Python Core
- **`python-style`** — PEP 8, naming, imports, logging with emoji prefixes
- **`python-typing`** — Type hints, Pydantic v2, Protocol, generics

### Django
- **`django-patterns`** — Models, views, admin, signals, middleware, Django Ninja
- **`django-drf`** — DRF serializers, viewsets, permissions, authentication
- **`celery-channels`** — Celery task patterns (Django or FastAPI), Django Channels (Django only)

### FastAPI
- **`fastapi-patterns`** — Routes, dependency injection, async patterns, auth
- **`sqlalchemy-patterns`** — SQLAlchemy 2.x (with or without FastAPI), Alembic migrations

### Testing
- **`pytest-patterns`** — Fixtures, parametrize, mocking, async testing

### Database
- **`postgresql-patterns`** — Schema design, indexing, query optimization, monitoring
- **`postgis-patterns`** — Spatial queries, GeoDjango, GeoAlchemy2

### Review
- **`review-contract`** — Shared finding format preloaded by every review agent

### Microservice Support
- **`microservice-focus`** — Service discovery, `--services` parsing, multi-service prompting, `<focus_context>` construction

### Development Tools
- **`setup`** — Interactive project configuration for review agents and workflow skills

### Content & Workflow
- **`commit`** — Conventional commits with gitmoji, logical grouping, pre-commit handling
- **`file-todos`** — File-based todo tracking
- **`resolve-pr-parallel`** — Parallel PR comment resolution

## MCP Servers

| Server | Description | Tools |
|--------|-------------|-------|
| `context7` | Framework documentation lookup | `resolve-library-id`, `query-docs` |

Supports 100+ frameworks including Django, FastAPI, SQLAlchemy, Celery, and more. Starts automatically when the plugin is enabled. If it doesn't, add it manually:

```bash
claude mcp add --transport http context7 https://mcp.context7.com/mcp
```

Or add it to a project `.mcp.json`:

```json
{
  "mcpServers": {
    "context7": { "type": "http", "url": "https://mcp.context7.com/mcp" }
  }
}
```

## Configuration

### Workflow Skills

Customize which skills load per workflow via `py-micro-superpowers.local.md` in your project root (legacy 4.x config files and component names still load):

```yaml
---
workflow_skills:
  brainstorm: [django-patterns, my-company-domain]
  plan: [django-patterns]
  work: [django-patterns, pytest-patterns]
  review: [django-patterns, pytest-patterns]
---
```

Skills are **additive** — loaded alongside each command's built-in skills. Project-local skills in `.claude/skills/` can also be referenced by name.

### Review Agents

Run `/setup` — it auto-detects your stack (Django, FastAPI, DRF, Celery, SQLAlchemy, PostgreSQL, PostGIS, Pydantic) and writes the `review_agents` roster used by `/workflows:review` into `py-micro-superpowers.local.md`.

## Microservice Support

Focus Gate logic lives in the `microservice-focus` skill, invoked once by each workflow command:

- **Auto-detection** — discovers services by the rules in [service-discovery.md](skills/microservice-focus/references/service-discovery.md): uv workspace members first, else `*/pyproject.toml` and `services/*/pyproject.toml`
- **Focus Gate** — each workflow command prompts for relevant services (or accepts `--services`)
- **Dependency-aware execution** — plans with `services:` YAML frontmatter execute in topological order (wavefront pattern)
- **Per-service context** — loads each service's README, dependencies, and structure before acting
- **Stack-aware routing** — Django patterns for Django services, FastAPI for FastAPI, per-service agent rosters

### Pipeline Mode

All workflow commands accept `--services` (skips the service prompt only) and `--non-interactive` (skips every question) for automated invocation:

```bash
/workflows:brainstorm --services order-service,payment-service --non-interactive "add cross-service event bus"
```

Without `--services`, pipeline mode focuses every discovered service, except that a spec's `## Services` section limits the spec copies and the plan split to the services it names.

### Documentation Output

| Doc Type | Single Service | Multi-Service |
|----------|---------------|---------------|
| Specs | `docs/superpowers/specs/` | `{service}/docs/superpowers/specs/` per service |
| Plans | `docs/superpowers/plans/` | Root overview + per-service plan files under `{service}/docs/superpowers/plans/` |

## How It Works

`/workflows:work` is the engine that turns plans into shipped code:

1. **Load context** — project workflow skills + microservice focus gate (execution order for multi-service plans)
2. **Delegate execution** — Subagent-driven (`superpowers:subagent-driven-development`: fresh implementer + reviewer per task) or Native (`superpowers:executing-plans`: this session implements, one whole-branch review). Pick with `--method`, or reuse the choice made at the end of `/workflows:plan`
3. **Python quality gate (mandatory)** — full pytest suite + ruff + mypy + pre-commit hooks must all pass; loops until clean
4. **Finish** — commit the gate's fixes by path, then hand off to `superpowers:finishing-a-development-branch` (merge, push and open a PR, keep, or discard), passing the deferred items, rulings and a Post-Deploy Monitoring & Validation section for the PR body. With `--non-interactive` it pushes and opens the PR without asking

Never ships with failing tests, never skips hooks.

## Services pane (optional)

`mods/services-pane/` is a separate, optional plugin in this repository: a live pane beside the chat that shows each service's planned vs actual changes, run waves, plan progress and last test result, with buttons to start work per service. The main plugin does not depend on it. Early access: it uses Claude Code's mod API, which may change.

```
/plugin install services-pane@py-micro-superpowers
```

Open it with `/services`. See [mods/services-pane/README.md](mods/services-pane/README.md).

## Try It Locally

[`examples/monorepo/`](examples/monorepo/README.md) holds three tiny FastAPI services (`lib-common`, `orders`, `payments`). Spin up a throwaway copy as its own git repo and load this checkout of the plugin:

```bash
./scripts/sandbox.sh --install
cd <printed path> && claude --plugin-dir <this repo>
```

The example README walks through brainstorm → plan → work → review on a cross-service feature and says what to check at each step. CI runs the example's pytest, ruff and mypy so it stays green.

## Development

`scripts/validate.sh` runs the structural checks CI enforces on every push: frontmatter integrity, reference-link resolution, script compilation, stale-reference guards, and component-count consistency.

## Version History

See [CHANGELOG.md](CHANGELOG.md) for detailed version history.

**Current version: 5.0.0** — Python-only cut, merged reviewers, refreshed guidance; see CHANGELOG.

## Contributing

Contributions are welcome. The plugin is open source under the MIT license.

1. Fork the repo and create a feature branch
2. Follow the conventions encoded in the plugin's own skills (PEP 8, type hints, pytest, conventional commits)
3. Run `./scripts/validate.sh` and the plugin against itself (`/workflows:review`) before opening a PR
4. Open a PR against `main` — include a short rationale and any relevant plan/spec docs

Issues, ideas, and discussion: [GitHub Issues](https://github.com/weorbitant/py-micro-superpowers/issues).

## License

MIT — See [LICENSE](LICENSE)

Original work copyright (c) 2025 [Kieran Klaassen](https://github.com/kieranklaassen). Modifications copyright (c) 2026 [BaronVonSario](https://github.com/BaronVonSario).
