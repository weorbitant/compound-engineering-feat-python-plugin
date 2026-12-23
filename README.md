<p align="center">
  <img src="docs/assets/banner.svg" alt="py-micro-superpowers — Superpowers for Python microservices" width="100%">
</p>

<h1 align="center">py-micro-superpowers</h1>

<p align="center"><strong>Superpowers for Python microservices.</strong></p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-5.2.1-6366f1" alt="Version 5.2.0"></a>
  <img src="https://img.shields.io/badge/agents-19-4b8bbe" alt="19 agents">
  <img src="https://img.shields.io/badge/commands-9-4b8bbe" alt="9 commands">
  <img src="https://img.shields.io/badge/skills-16-4b8bbe" alt="16 skills">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

A Claude Code plugin for teams that build Python services (Django, FastAPI, Celery, PostgreSQL, PostGIS) with Claude, in a single repo or a multi-service monorepo. It runs on top of the [`superpowers`](https://github.com/obra/superpowers) plugin: superpowers owns the process (brainstorm, plan, execute, finish), and this plugin adds the Python layer: 19 agents (13 of them Python reviewers), 16 skills, a Python quality gate (pytest, ruff, mypy, pre-commit) and service-aware orchestration for monorepos.

After [installing](#installation) both plugins, run `/setup` once per repo, then four commands per feature:

```
/setup
/workflows:brainstorm add rate limiting to the payment API
/workflows:plan docs/superpowers/specs/2026-04-01-rate-limiting-design.md
/workflows:work docs/superpowers/plans/2026-04-01-rate-limiting.md
/workflows:review
```

> Formerly `compound-engineering-feat-python`. Originally forked from [Compound Engineering Plugin](https://github.com/EveryInc/compound-engineering-plugin) by [Kieran Klaassen](https://github.com/kieranklaassen), fully rewritten for the Python ecosystem.

## Prerequisites

| Tool | Needed | Used for |
|------|--------|----------|
| [Claude Code](https://docs.anthropic.com/en/docs/claude-code) | Required | Runs the plugin. |
| `superpowers` 7.1.0 or later, from `obra/superpowers-marketplace` | Required | The process skills every workflow command delegates to. The session-start check warns when it is missing or older. |
| `python3` | Required | The session-start dependency check, and the review command's lookup of superpowers' baseline reviewer. |
| `git`, with an `origin` remote | Required | Branches, worktrees, diffs, and default-branch detection from `origin/HEAD`. |
| `ruff`, `mypy`, `pre-commit` in each service | Required by `/workflows:work` | The Python quality gate. The brainstorm light gate skips a tool that is not installed. |
| `gh` (authenticated) | Optional | PR targets for `/workflows:review`, `/resolve-pr-parallel`, `/reproduce-bug` and `/report-bug`. |
| `uv` or Poetry | Optional | Runs each service's tools through `uv run` or `poetry run`, picked from the nearest lockfile. Without either, tools run bare and installs use `pip install -e .`. |

## Installation

1. Install `superpowers` 7.1.0 or later from its author's marketplace (the official marketplace may still serve 7.0.x):

   ```
   /plugin marketplace add obra/superpowers-marketplace
   /plugin install superpowers@superpowers-marketplace
   ```

   Already on `superpowers@claude-plugins-official` 7.0.x? Run `/plugin uninstall superpowers@claude-plugins-official` first, so the skills are not loaded twice.

2. Add this repo as a marketplace and install the plugin:

   ```
   /plugin marketplace add weorbitant/py-micro-superpowers
   /plugin install py-micro-superpowers@py-micro-superpowers
   ```

   To install from a local clone, use `/plugin marketplace add /path/to/checkout` instead.

### OpenCode V2

Add superpowers and this plugin to `~/.config/opencode/opencode.json` (or the project's `opencode.json`), then restart OpenCode:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "superpowers@git+https://github.com/obra/superpowers.git",
    "py-micro-superpowers@git+https://github.com/weorbitant/py-micro-superpowers.git"
  ]
}
```

For a local clone, use its absolute path instead of the `git+https` entry. The agents, commands, skills and context7 are the ones Claude Code gets, under the same names. Differences:

- **Models.** Agents use the session's model. To keep the tiers, map them in the plugin's options with any `provider/model`:

  ```json
  {
    "package": "py-micro-superpowers@git+https://github.com/weorbitant/py-micro-superpowers.git",
    "options": { "models": { "opus": "anthropic/claude-opus-5-6", "sonnet": "anthropic/claude-sonnet-5-6", "haiku": "anthropic/claude-haiku-5-5" } }
  }
  ```
- **Commands** run from the interactive interface. `opencode run "/setup"` sends the text to the model instead of running the command.
- **Missing superpowers** is reported when a command runs, not at session start.
- **The services pane** is a Claude Code mod and is not available.

OpenCode V1 is not supported.

## Quick Start

| # | Run | Result |
|---|-----|--------|
| 0 | `/setup` | Detects your stack and writes `py-micro-superpowers.local.md`: the review roster and the skills each workflow loads. Once per repo. |
| 1 | `/workflows:brainstorm <idea>` | A spec at `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`, or, for a quick task, the change itself. |
| 2 | `/workflows:plan <spec path>` | A committed plan at `docs/superpowers/plans/YYYY-MM-DD-<feature>.md` with `status: active`. |
| 3 | `/workflows:work <plan path>` | The plan executed on a feature branch, the quality gate passed, then finishing: merge locally, push and open a PR, or keep the branch. |
| 4 | `/workflows:review` | Python reviewers plus superpowers' baseline reviewer on the branch; findings reported inline. |

In a monorepo each command first asks which services are in scope. See [Microservice Support](#microservice-support).

## Workflows

The `workflows:` prefix avoids a clash with Claude Code's built-in `/plan` and `/review`.

```mermaid
flowchart LR
    B["/workflows:brainstorm"] -->|"spec<br/>docs/superpowers/specs/"| P["/workflows:plan"]
    B -->|"quick task, one-file tool,<br/>change shown whole"| LG["light gate<br/>ruff, mypy, pytest"]
    P -->|"plan, status: active<br/>docs/superpowers/plans/"| W["/workflows:work"]
    W -->|"feature branch<br/>merged, PR or kept"| R["/workflows:review"]
    R --> OUT["inline report<br/>P1 / P2 / P3"]
    R -->|"--todos"| TD["todos/<br/>for /triage and /resolve-todos"]
    B -.-> SB["superpowers:brainstorming"]
    P -.-> SP["superpowers:writing-plans"]
    W -.-> SW["superpowers:subagent-driven-development<br/>or superpowers:executing-plans,<br/>then superpowers:finishing-a-development-branch"]
    R -.-> SR["superpowers baseline reviewer<br/>+ Python reviewer roster"]
```

Dotted arrows point to what each command hands the work to. Each command first loads the skills listed for it in `workflow_skills` and runs the focus gate (monorepos only).

| Command | Purpose |
|---------|---------|
| `/workflows:brainstorm` | Explore an idea with `superpowers:brainstorming`, then write a spec or build a small change. |
| `/workflows:plan` | Turn a spec or description into a committed implementation plan with `superpowers:writing-plans`. |
| `/workflows:work` | Execute a plan through a superpowers executor, enforce the Python quality gate, then hand off to finishing. |
| `/workflows:review` | Run the relevant reviewers of the Python roster and superpowers' baseline reviewer in parallel and merge their findings. |

Flags:

- `--services svc-a,svc-b` (all four): focus on these services and skip the service prompt. Every other question is still asked.
- `--non-interactive` (all four): pipeline mode, described under [Microservice Support](#microservice-support).
- `--method subagent|native` (work): Subagent-driven (`superpowers:subagent-driven-development`: a fresh implementer and reviewer per task) or Native (`superpowers:executing-plans`: this session implements, one whole-branch review). Default: the method picked at the end of `/workflows:plan`, else a question; Subagent-driven in pipeline mode.
- `--no-ship` (work): stop after the quality gate, before finishing.
- `--todos` (review): also write each finding as a todo file under `todos/` for `/triage` and `/resolve-todos`. `--no-todos` (4.4.0) is accepted and ignored.

### Brainstorm outcomes

`superpowers:brainstorming` sizes the work. A **small change** or **project** gets a spec; next step is `/workflows:plan <spec path>`. A **quick task**, **one-file tool** or **change shown whole** is built at once, with no spec. Those three skip `/workflows:work`, so brainstorm runs a light gate on every service with changed files: `ruff check`, `ruff format --check`, `mypy .` (or the configured type checker) and `pytest -q`. It reports pass or fail and fixes nothing.

### How `/workflows:work` runs

1. **Load context.** Workflow skills, the focus gate, and the wave order for multi-service plans.
2. **Workspace.** One worktree and feature branch via `superpowers:using-git-worktrees`, then install and a baseline `pytest` per service. The plan must be committed (`/workflows:plan` commits it), because the worktree is created from `HEAD`.
3. **Execute.** One executor run per plan: the input plan, or each per-service plan in wave order, one at a time.
4. **Quality gate (mandatory).** The full `pytest` suite, ruff and mypy per service, then `pre-commit run --all-files`. All must pass on the final code; a check that still fails after three fix attempts stops the run with a report. For changes to auth, payments, personal data, migrations or service contracts it also runs the matching reviewers from `review_agents`. Then it writes a Post-Deploy Monitoring & Validation section for the PR, marks finished per-service plans `status: completed` and commits the gate's fixes by path.
5. **Finish.** `superpowers:finishing-a-development-branch` offers: merge locally, push and create a PR, or keep the branch. In pipeline mode it pushes and opens the PR without asking. Only after a merge or a PR is the input plan marked `completed`.

It never skips hooks (`--no-verify`) and never ships with failing tests.

### How `/workflows:review` runs

Targets: empty (the current branch against the default branch), a PR number or GitHub URL, a branch name, or a `.md` plan or spec.

```mermaid
flowchart TD
    T["review target"] --> CFG["py-micro-superpowers.local.md<br/>per-service file first<br/>PR target: read from the base branch"]
    CFG --> ROS["review_agents roster<br/>python-lint dropped,<br/>4.x names mapped via legacy-names.md"]
    T --> MIG{"migrations in the diff?"}
    MIG -->|yes| MR["migration-reviewer"]
    ROS --> REL["relevance: skip reviewers<br/>whose domain the diff<br/>does not touch"]
    REL --> DISPATCH["parallel dispatch, one message"]
    MR --> DISPATCH
    CS["code-simplicity-reviewer<br/>when code changed"] --> DISPATCH
    BL["superpowers baseline reviewer<br/>code-reviewer.md, general-purpose"] --> DISPATCH
    DISPATCH --> MERGE["merge: P1/P2/P3, dedupe,<br/>check low-confidence findings,<br/>drop protected artifacts"]
    MERGE --> OUT["inline report<br/>+ baseline verdict + Go/No-Go"]
    MERGE -.->|"--todos"| TODO["todos/*.md"]
```

- **Config from the base branch.** For a PR target, the roster, review context, project agents and project skills come from the PR's base branch, so a PR cannot change how it is reviewed. Branch and doc targets read the working tree.
- **Relevance.** `review_agents` lists who may review; the diff decides who runs. Reviewers whose domain is untouched are skipped, and the report names them. `security-sentinel` (on any code, configuration or dependency change) and project agents are never skipped.
- **PR targets.** Interactive mode checks out the PR (or uses a worktree). Pipeline mode never switches your branch: it reviews the PR in a temporary detached worktree, and needs a clean working tree.
- **Doc targets** (`.md`): only `architecture-strategist` plus the roster's stack reviewers and project agents whose stack the document names; no diff, no simplicity reviewer, no baseline.
- **Output.** Findings use the `review-contract` format, mapped to P1/P2/P3. Low-confidence findings are checked against the code; those that reading cannot settle are listed as "Unconfirmed", without a priority. "Declined to judge" items are listed for you to decide. `migration-reviewer` adds a Go/No-Go section. Without a config file, interactive mode runs `/setup` first; pipeline mode and PR targets run with no roster (the simplicity and baseline reviewers still run).

## Commands

| Command | Description |
|---------|-------------|
| `/setup` | Detect the stack and write `py-micro-superpowers.local.md` (roster and workflow skills). Rewrites 4.x names only after asking. |
| `/deepen-plan <plan>` | Research the open questions in a plan, add what changes the implementation to the tasks it affects, and commit it. |
| `/reproduce-bug <issue>` | Reproduce a GitHub issue as a failing pytest test. |
| `/triage` | Go through findings or pending todos one at a time: approve (pending → ready), skip, or edit first. Writes no code. |
| `/resolve-todos` | Resolve todo files under `todos/`, delegating independent groups to `pr-comment-resolver` agents, then test and commit. |
| `/resolve-pr-parallel` | Resolve PR review threads, in parallel where independent; after the push, mark them resolved on GitHub. |
| `/commit` | Group uncommitted changes into logical conventional commits with gitmoji. |
| `/report-bug` | File a bug against this plugin as a GitHub issue, after you approve the text. |

`/setup`, `/resolve-pr-parallel` and `/commit` are skills you invoke by name. `/resolve-todos` and `/resolve-pr-parallel` never push without asking; with `--non-interactive` they skip the push, and `/resolve-pr-parallel` leaves the threads open. `/setup` honors `--non-interactive` only for the legacy-name rewrite: it prints the proposal and stops.

## Agents (19)

Workflows dispatch agents as sub-processes. The model tier follows the stakes:

- **Opus**: architecture, security, migrations and deploy safety, performance, and user-flow gap analysis of specs (`spec-flow-analyzer`).
- **Sonnet**: framework and test reviewers, researchers, PR comment resolution.
- **Haiku**: linting and type-checking.

Plugin agents are dispatched as `py-micro-superpowers:<dir>:<name>`, for example `py-micro-superpowers:review:python-quality-reviewer`. Roster entries in `review_agents` stay bare names. Review and research agents are read-only and honor `<focus_context>`; review agents also preload the `review-contract` skill. When a finding depends on version-specific library behaviour, reviewers check it through the bundled context7 MCP server instead of asserting from memory.

### Review

| Agent | Model | Focus |
|-------|-------|-------|
| `python-quality-reviewer` | sonnet | Semantic typing, Pydantic v2, error handling, readability (mechanical style is left to ruff) |
| `django-reviewer` | sonnet | Models, views, URLs, admin, signals, middleware, Django Ninja |
| `django-drf-reviewer` | sonnet | DRF serializers, viewsets, permissions, pagination |
| `django-celery-reviewer` | sonnet | Task design, idempotency, retry strategy, queue routing |
| `fastapi-reviewer` | sonnet | Routes, DI, async correctness, OpenAPI, plus the SQLAlchemy data layer |
| `pytest-reviewer` | sonnet | Fixtures, isolation, assertions, mocking, async |
| `postgresql-reviewer` | sonnet | N+1 queries, indexing, constraints, transactions, connection pooling |
| `postgis-reviewer` | sonnet | SRID consistency, spatial indexing, GeoDjango |
| `migration-reviewer` | opus | Migration safety, backfills, schema drift, deploy Go/No-Go and service order (Django and Alembic) |
| `architecture-strategist` | opus | Architectural integrity, patterns, anti-patterns, duplication |
| `performance-oracle` | opus | Algorithmic complexity, async runtime, memory, caching |
| `security-sentinel` | opus | Security audits, PII handling, OWASP |
| `code-simplicity-reviewer` | sonnet | Simplicity and minimalism; runs in `/workflows:review` whenever code changed |

`python-lint` is for lint runs on request. `/workflows:work` runs ruff and mypy itself, and review drops `python-lint` from the roster with a note.

### Research

| Agent | Model | Focus |
|-------|-------|-------|
| `best-practices-researcher` | sonnet | Official docs, version constraints, community practice |
| `git-history-analyzer` | sonnet | Git history and code evolution |
| `repo-research-analyst` | sonnet | Repository structure, service map, compose and CI, conventions |

### Workflow

| Agent | Model | Focus |
|-------|-------|-------|
| `python-lint` | haiku | ruff and mypy: lint, format check, type check |
| `pr-comment-resolver` | sonnet | Implements a review comment or todo, or a group on the same files |
| `spec-flow-analyzer` | opus | User-flow gaps in a spec or plan |

## Skills (16)

Skills hold domain knowledge that commands and agents load on demand. Process skills (brainstorming, planning, TDD, worktrees, parallel agents) come from superpowers.

| Group | Skill | Covers |
|-------|-------|--------|
| Python | `python-style` | PEP 8 overrides, naming, imports, ruff, logging with emoji prefixes |
| Python | `python-typing` | PEP 695 type hints, Protocols, generics, Pydantic v2 |
| Django | `django-patterns` | Models, views, admin, signals, middleware, Django Ninja |
| Django | `django-drf` | DRF serializers, viewsets, permissions, authentication |
| Django | `celery-channels` | Celery tasks (Django or FastAPI), Django Channels |
| FastAPI | `fastapi-patterns` | Routes, dependency injection, async patterns, auth |
| FastAPI | `sqlalchemy-patterns` | SQLAlchemy 2.x (with or without FastAPI), Alembic |
| Testing | `pytest-patterns` | Fixtures, parametrize, mocking, async tests |
| Database | `postgresql-patterns` | Schema design, indexing, query optimization, monitoring |
| Database | `postgis-patterns` | Spatial queries, GeoDjango, GeoAlchemy2 |
| Review | `review-contract` | The finding format every review agent uses |
| Monorepo | `microservice-focus` | Service discovery, `--services`, the focus gate, `<focus_context>` |
| Tools | `setup` | Interactive configuration (`/setup`) |
| Tools | `commit` | Conventional commits with gitmoji, logical grouping, pre-commit handling |
| Tools | `file-todos` | File-based todos under `todos/` |
| Tools | `resolve-pr-parallel` | Parallel PR comment resolution |

The twelve knowledge skills (all but `setup`, `commit`, `file-todos` and `resolve-pr-parallel`) are hidden from the `/` menu; commands, agents and Claude load them when relevant.

## MCP Server

| Server | Purpose | Tools |
|--------|---------|-------|
| `context7` | Current framework and library documentation | `resolve-library-id`, `query-docs` |

It starts with the plugin. If it does not, add it by hand:

```bash
claude mcp add --transport http context7 https://mcp.context7.com/mcp
```

## Configuration

Configuration lives in `py-micro-superpowers.local.md` at the repo root: YAML frontmatter plus a markdown body. `/setup` writes it; you can edit it by hand.

```markdown
---
review_agents: [python-quality-reviewer, pytest-reviewer, code-simplicity-reviewer, security-sentinel, performance-oracle, fastapi-reviewer]
workflow_skills:
  brainstorm: [fastapi-patterns]
  plan: [fastapi-patterns]
  work: [fastapi-patterns, pytest-patterns]
  review: [fastapi-patterns, pytest-patterns]
---

# Review Context

Services keep state in memory on purpose; do not flag the missing database.
```

| Key | Value | Read by |
|-----|-------|---------|
| `review_agents` | Bare agent names: plugin agents or project agents in `.claude/agents/<name>.md` | `/workflows:review`; `/workflows:work`'s optional reviewers |
| `workflow_skills.brainstorm` | Skill names, loaded in addition to the command's own | `/workflows:brainstorm` |
| `workflow_skills.plan` | Same | `/workflows:plan`, `/deepen-plan` |
| `workflow_skills.work` | Same | `/workflows:work` |
| `workflow_skills.review` | Same | `/workflows:review` |

- **Skill names** can be this plugin's skills, project skills in `.claude/skills/`, or your own. A missing key or empty list adds nothing. An unknown name is skipped with a warning.
- **Markdown body.** Everything below the frontmatter is passed to reviewers as a `<review_context>` block, by `/workflows:review` and by `/workflows:work`'s optional reviewers. Use it for project rules reviewers should know.
- **Per-service config.** In a monorepo, `/workflows:review` reads `{service}/py-micro-superpowers.local.md` for each changed service first and falls back to the root file, so services can have different rosters.
- **PR reviews** read all of this from the PR's base branch.
- **4.x configs.** Old agent and skill names still resolve; they are listed in [legacy-names.md](skills/setup/references/legacy-names.md). Configs are never rewritten except by `/setup`, after asking.

## Microservice Support

Multi-service mode turns on when discovery finds two or more services, or when `--services` is passed. Otherwise every command treats the repo as one service.

```mermaid
flowchart TD
    D["service discovery<br/>uv workspace members, else<br/>*/pyproject.toml + services/*/pyproject.toml"] --> G{"focus gate"}
    G -->|"--services, a prompt,<br/>or all in pipeline mode"| FC["focus_context block<br/>passed to sub-agents"]
    FC --> SPEC["brainstorm: spec copy per service<br/>{service}/docs/superpowers/specs/"]
    SPEC --> PLAN["plan: root overview with services: graph<br/>+ {service}/docs/superpowers/plans/"]
    PLAN --> W1["work: wave 1<br/>services with no depends_on"]
    W1 --> W2["work: wave 2, 3 ...<br/>one service at a time, one worktree"]
    W2 --> GATE["quality gate per service"]
    SHIP["ship-only: /workflows:work root plan<br/>all per-service plans completed"] --> GATE
    GATE --> FIN["finishing: one branch, one PR"]
```

- **Service discovery** follows [service-discovery.md](skills/microservice-focus/references/service-discovery.md): uv workspace members first, else top-level and `services/*` folders with a `pyproject.toml`.
- **Focus gate.** Each workflow command asks which services are in scope, or takes `--services`. The chosen services, their stacks and their internal dependencies go into a `<focus_context>` block that every sub-agent receives, so nested agents stay on the right services. superpowers' executors are the exception: they get the service from the plan header instead.
- **Runner detection.** Each service's tools run as `uv run`, `poetry run` or bare, picked by walking up from the service to the repo root until a `uv.lock`, a `poetry.lock` or a Poetry `pyproject.toml` decides, so uv workspace members use the workspace's `uv.lock`. See the same file.
- **Dependency order.** `/workflows:plan` writes a `services:` graph (`depends_on`) into the root plan. `/workflows:work` runs the per-service plans in waves; services in a cycle are treated as independent.
- **Ship-only run.** `/workflows:work <root plan>` when every per-service plan is `status: completed` skips execution and goes straight to the quality gate and finishing. This is how you ship after running services one by one with `--services <svc> --no-ship`; the services pane's Ship button uses it.
- **Per-service rosters.** `/workflows:review` loads each changed service's own config, if it has one.

### Where documents go

| Document | Single service | Multi-service |
|----------|----------------|---------------|
| Spec | `docs/superpowers/specs/` | A copy per target service in `{service}/docs/superpowers/specs/`; the root copy is removed |
| Plan | `docs/superpowers/plans/` | Root overview (graph, order, links) in `docs/superpowers/plans/`, plus a plan per service in `{service}/docs/superpowers/plans/` |

### Pipeline mode

`--non-interactive` turns on pipeline mode for automated runs: no command asks a question. `--services` alone does not turn it on; it only skips the service prompt.

```
/workflows:brainstorm --services orders,payments --non-interactive "add refunds"
```

- Without `--services`, every discovered service is in focus, except that a spec's `## Services` section limits the spec copies and the plan split to the services it names.
- Brainstorm takes the description as the full intent and records its own decisions in the spec as assumptions.
- A missing argument stops with an error. `/workflows:work` without a plan path picks the newest root plan with `status: active`.
- `/workflows:work` uses Subagent-driven unless `--method` says otherwise, and pushes and opens the PR at finishing.
- `/workflows:review` writes no todo files unless `--todos` is given.
- `/resolve-todos` and `/resolve-pr-parallel` skip the push. `/setup` prints a proposed legacy-name rewrite and stops.

### Services pane (optional)

`mods/services-pane/` is a separate, optional plugin: a live pane beside the chat that shows the current work (stage, open task, running agents) and what each service or library is (technologies, dependencies, reviewers), which ones a plan affects and which have changed, with waves, plan progress and last test result, plus Start work, Review and Ship buttons. It opens by itself when a multi-service plan is written. The main plugin does not depend on it. It uses Claude Code's early-access mod API, which may change.

```
/plugin install services-pane@py-micro-superpowers
```

Open it with `/services`. See [mods/services-pane/README.md](mods/services-pane/README.md).

## Try It Locally

[`examples/monorepo/`](examples/monorepo/README.md) holds three small FastAPI services (`lib-common`, `orders`, `payments`). `scripts/sandbox.sh` copies it into a throwaway git repo, with a local bare repo next to it as `origin`, and loads this checkout of the plugin:

```bash
./scripts/sandbox.sh --install
cd <printed path> && claude --plugin-dir <this repo>
```

The example README walks through brainstorm → plan → work → review on a cross-service feature and says what to check at each step. The local `origin` is not GitHub, so keep the branch at finishing (or pass `--no-ship`). CI runs the example's pytest, ruff and mypy.

## Upgrading from 4.x

- Read the 5.0.0 "Upgrading" list and the 4.4.0 "Upgrade notes" in [CHANGELOG.md](CHANGELOG.md). Coming from 4.3.x, you need superpowers 7.1.0 from `obra/superpowers-marketplace`.
- Old names in your config keep working; [legacy-names.md](skills/setup/references/legacy-names.md) lists what each maps to.
- `/workflows:review` now reports inline; pass `--todos` to get todo files.
- Run `/setup` to refresh the roster and drop old names.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Session start: `superpowers is not installed` | Install it from `obra/superpowers-marketplace` (see [Installation](#installation)). |
| Session start: `superpowers X is older than 7.1.0` | The official marketplace may still serve 7.0.x. Run `/plugin uninstall superpowers@claude-plugins-official`, then install from `obra/superpowers-marketplace`. |
| Session start: `superpowers X is a prerelease older than 7.1.0` | Install the 7.1.0 release from `obra/superpowers-marketplace`. |
| Session start: `python3 is not on PATH` | Install `python3` and restart Claude Code. The check cannot verify superpowers without it. |
| Session start: `could not read installed_plugins.json` | The file is not valid JSON. Restart Claude Code, or reinstall superpowers. |
| `Agent type not found` | A dispatch used the flat name `py-micro-superpowers:<name>`. Plugin agents are `py-micro-superpowers:<dir>:<name>`. In `review_agents`, use bare names. |
| A command stops because it cannot find the default branch | It reads `origin/HEAD` and never assumes `main`. Add a remote (`git remote add origin <url>`), then run `git remote set-head origin --auto`. |
| `No active plan under docs/superpowers/plans/` (pipeline mode) | Pass the plan path, or make sure the root plan's frontmatter has `status: active`. Plans marked `completed` are skipped. |
| `/workflows:work` stops: plan missing from the worktree | The worktree is created from `HEAD`. Commit the plan and run again. |
| Light gate prints `[service] mypy skipped: not installed` | `<runner> mypy --version` failed in that service. Add the tool to the service's dev dependencies, or check which lockfile selects the runner. |
| `Working tree is not clean; commit or stash changes before a pipeline PR review.` | Commit or stash, then rerun. |
| `Baseline reviewer skipped (superpowers >= 7.1.0 code-reviewer.md not found)` | superpowers 7.1.0 is not installed at user scope or for this project. The rest of the review still ran. |
| No services in the services pane | The pane lists only top-level folders with a `pyproject.toml`; `services/*` and nested uv workspace members do not appear. |

## Contributing

Contributions are welcome under the MIT license.

1. Read [CLAUDE.md](CLAUDE.md): versioning, naming, the checklists for adding agents, skills and commands, and what `scripts/validate.sh` checks.
2. Fork the repo and create a feature branch.
3. Run `./scripts/validate.sh` (frontmatter, links, references, versions, leftover names, and that `plugin.json`'s description states the agent, command and skill counts on disk) and, on your change, `/workflows:review`.
4. Open a PR against `main` with a short rationale.

CI (`.github/workflows/validate.yml`) runs on pull requests and on pushes to `main`: `validate.sh` plus shellcheck, `claude plugin validate` plus the services-pane tests, and the example monorepo's pytest, ruff and mypy.

[docs/](docs/README.md) holds the design records (specs, plans, verification) of this plugin's own releases. They are history, not user documentation.

Issues and ideas: [GitHub Issues](https://github.com/weorbitant/py-micro-superpowers/issues).

## Version History

See [CHANGELOG.md](CHANGELOG.md).

**Current version: 5.2.1**: runs in OpenCode V2 too.

## License

MIT — See [LICENSE](LICENSE)

Original work copyright (c) 2025 [Kieran Klaassen](https://github.com/kieranklaassen). Modifications copyright (c) 2026 [BaronVonSario](https://github.com/BaronVonSario).
