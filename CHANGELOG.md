# Changelog

All notable changes to py-micro-superpowers will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [5.2.1] - 2026-12-22

### Changed
- `services-pane` 0.2.0:
  - Rows say what each service is: service or library, technologies, Python version, and its reviewers. Selecting one adds its description, dependencies with the plan's reasons, and what uses it.
  - The header and status line say which services the plan affects and how many have changed. The pane opens once when a new multi-service plan is written; on a narrow terminal a toast names the services.
  - New signals: `changing now`, `retest: X changed` for services whose dependency changed, `⚠ no <reviewer>` when a technology's reviewer is missing from the roster, and planned files marked changed or untouched.
  - A box at the top shows the current work: stage, whose turn it is, the open task, overall progress, running agents and the next service.
  - Each service has its own box. Pressing one opens its details and buttons inside it; pressing it again, or Close, closes them.
  - Colours from the Claude Code theme, emojis and progress bars.
  - A Review button runs `/workflows:review` on the selected service.
  - The status line and Ship go away once the root plan is completed.
- `scripts/sandbox.sh` prints a start command that also loads the pane.

### Fixed
- `services-pane` finds services under `services/*` and uv workspace members, by the main plugin's discovery rules.
- `services-pane` keeps a finished service's task count after the executor deletes its ledger; it fell back to 0 until the quality gate passed.
- `services-pane` no longer counts plans and specs saved in a service as changes to it.

## [5.2.0] - 2026-12-22

### Added
- OpenCode V2 support. `index.js` registers the same agents, commands and skills, plus context7, when OpenCode loads the plugin. See README, "OpenCode V2".
- `scripts/validate.sh` check 21 tests the adapter, and check 9 also compares the version in `package.json`.

## [5.1.0] - 2026-12-22

Prompts and orchestration retuned for Claude 5 models, following [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/).

### Changed
- `/workflows:review` runs only the roster reviewers whose domain the diff touches, and names the ones it skips. `security-sentinel` (on any code, configuration or dependency change) and project agents always run; `code-simplicity-reviewer` runs whenever code changed.
- Review agents report low-confidence findings instead of dropping them. `/workflows:review` checks each against the code and lists the ones it cannot settle as "Unconfirmed".
- `/workflows:work`'s quality gate runs ruff and mypy itself instead of dispatching `python-lint`, re-runs only the checks a fix could affect, and stops with a report when a check still fails after three attempts. Its extra reviewers run only for auth, payments, personal data, migrations and service contracts.
- `/deepen-plan` starts from the plan's open questions, answers small ones directly and delegates the rest. It no longer dispatches an agent per task, per skill and per reviewer.
- `/resolve-todos` and `/resolve-pr-parallel` fix small items directly, delegate independent groups, never split one file between agents, and run the affected tests before committing.
- `/reproduce-bug` uses research agents only when the issue does not point at the code.
- `/triage` is shorter and no longer shows an invented time estimate.
- `python-lint` changes files or commits only when asked.
- `security-sentinel` states what makes a finding Critical, Important or Minor, replacing "always assume the worst-case scenario".
- Agent prompts state goals and criteria instead of personas, passes and repeated checklists. The domain checklists are unchanged, and now say they are not a limit.

### Removed
- Example dialogues in agent bodies: only the dispatched agent saw them, so they never helped routing.
- `<thinking>` blocks in `/deepen-plan`.

### Added
- `scripts/validate.sh` check 20 fails on both removed patterns; CLAUDE.md has a "Writing prompts" section.

### Fixed
- `/deepen-plan` commits the plan. Before, `/workflows:work` executed the old version, because its worktree is created from `HEAD`. `/workflows:work` now also stops when the plan in the worktree differs from the one in the checkout.
- `/deepen-plan` on a multi-service plan deepens the per-service plans, where the tasks are.
- `/resolve-pr-parallel` resolves threads only after the push. In pipeline mode it marked threads resolved while the fixes were still unpushed.
- `/resolve-todos` closes todos with the `complete` status that `file-todos` defines, instead of the undefined `wont_fix` and "resolved".
- `/workflows:brainstorm`, `/workflows:plan` and `/workflows:work` pointed at the wrong file for the legacy-name rules.
- `/workflows:work` no longer suggests `git stash && git stash pop` as a way to run pre-commit hooks.
- `/report-bug` shows the issue for approval before publishing it, and no longer includes the host name.
- `security-sentinel` no longer asks for a per-category compliance status, which the review contract forbids.
- `/setup` no longer mentions a data-integrity reviewer in the Comprehensive depth.

## [5.0.0] - 2026-12-21

### Removed
- Frontend, media and browser components: skills `agent-browser`, `agent-native-architecture`, `frontend-design`, `gemini-imagegen`, `rclone`, `document-review`; agents `design-iterator`, `design-implementation-reviewer`, `agent-native-reviewer`.
- `bug-reproduction-validator` agent (use `/reproduce-bug`).
- Commands `feature-video`, `test-browser`, `agent-native-audit`, `generate_command`, `changelog`; `create-agent-skill` and `heal-skill` (use `superpowers:writing-skills`); `resolve_parallel` (use `superpowers:dispatching-parallel-agents`).
- The 4.x config-file fallback: commands and `/setup` read only `py-micro-superpowers.local.md`.

### Changed
- `migration-reviewer` absorbs `data-integrity-guardian` and `deployment-verification-agent`, including the deploy Go/No-Go section and service order; with nothing in scope it answers `Not applicable (no migrations)`.
- `/reproduce-bug` writes a failing pytest.
- Renamed: `/resolve_todo_parallel` to `/resolve-todos`, skill `django-async` to `celery-channels`, skill `fastapi-sqlalchemy` to `sqlalchemy-patterns`.
- Single-owner reviewers: N+1, indexes and style each have one reviewing agent instead of several.
- `/workflows:review` reports findings inline by default; `--todos` opts in to todo files; `--no-todos` is accepted and ignored.
- `/workflows:review` picks the baseline reviewer from `installed_plugins.json`.
- Skill descriptions are "Use when" triggers; `model:` is removed from skills.
- The 12 knowledge skills are hidden from the `/` menu (`user-invocable: false`).
- Django 5.2/6.0 guidance: `CheckConstraint(condition=)`, Celery `on_commit` / `delay_on_commit`, pytest-asyncio 1.x.
- FastAPI guidance: `Annotated` dependencies, lifespan and ASGI middleware, and a commit-on-success dependency with `scope="function"`.
- Python guidance: PEP 695 type syntax first, one conventions source (`python-style`), uv commands throughout.
- PostgreSQL guidance covers versions 15-18; `postgresql-reviewer` checks composite-index column order (equality columns first, then the `ORDER BY` or range column).
- Security guidance: OWASP 2025 Python checks; `pip-audit` with `--require-hashes`.
- CI pins claude-code, and the mod job now blocks.

### Added
- Legacy-name table (`skills/setup/references/legacy-names.md`): 4.x names in `review_agents` and `workflow_skills` still resolve, with a one-line note or warning.
- `scripts/validate.sh` check 18 (skill conventions: "Use when" description, no `model:`) and check 19 (removed or renamed names appear only in CHANGELOG, `docs/` and the legacy table); check 16 now also catches flat agent refs and slash commands in code fences.

### Fixed
- The light gate gates every service with changed files (each path maps to its nearest directory with a `pyproject.toml`) and probes each tool first: a tool that is not installed is skipped with a note; a tool that runs and fails is reported.
- Runner detection walks up to the nearest lockfile, so uv workspace members use the workspace's `uv.lock` (plan test commands, work installs, the light gate).
- `/workflows:plan` writes `status: active` in single-service mode too; in pipeline mode `/workflows:work` without a plan path picks the newest `status: active` plan.
- `/workflows:work` marks the input plan `completed` only after finishing succeeds (merged locally, or pushed with a PR).
- Default-branch detection reads `origin/HEAD` (with fallbacks) and never assumes `main`.
- `--non-interactive` never asks a question: brainstorm and plan stop with an error when the argument is missing, and `/setup` prints a legacy-name rewrite without writing it.
- In pipeline mode `/workflows:review` reviews a PR in a temporary detached worktree instead of switching the user's branch, and stops if the working tree is not clean.
- `/workflows:review` maps each changed path to its nearest discovered service (uv workspaces and `services/*` included), so a nested `pyproject.toml` no longer hides its service; in pipeline mode `<focus_context>` covers only the changed services.
- `/workflows:review` reads review config (`local.md` files, project agents and skills) from a PR's base branch, so a PR cannot change its own reviewers or review context.
- `/workflows:review` follows the `setup` and `file-todos` skill files instead of invoking skills that disable model invocation.
- The markdown body of `py-micro-superpowers.local.md` reaches review agents as `<review_context>`.
- In pipeline mode without `--services`, a spec's `## Services` section limits brainstorm's spec copies and plan's split to the services it names; a named service that discovery did not find stops the run.
- The session-start dependency check warns when `python3` is missing, treats a superpowers prerelease (e.g. `7.1.0-rc1`) as older than the release, and treats a build-sha suffix as the release.
- `/resolve-todos` protects the same pipeline artifacts as `/workflows:review`.
- `/workflows:work` passes the service path and `<focus_context>` to `python-lint`.
- `postgresql-reviewer` flags missing uniqueness (code that assumes a unique column with no constraint behind it) instead of unique constraints without an index.

### Upgrading
Old names in `py-micro-superpowers.local.md` keep working: they are mapped or skipped with a one-line note, and the file is never rewritten except by `/setup`.
- Agent `data-integrity-guardian`: now `migration-reviewer`.
- Agent `deployment-verification-agent`: now `migration-reviewer` (runs once if both are listed).
- Agent `bug-reproduction-validator`: removed; use `/reproduce-bug`.
- Agent `agent-native-reviewer`: removed.
- Agent `design-iterator`: removed.
- Agent `design-implementation-reviewer`: removed.
- Skill `django-async`: now `celery-channels`.
- Skill `fastapi-sqlalchemy`: now `sqlalchemy-patterns`.
- Skills `agent-browser`, `agent-native-architecture`, `frontend-design`, `gemini-imagegen`, `rclone`, `document-review`: removed.
- Command `resolve_todo_parallel`: now `/resolve-todos`.
- Commands `feature-video`, `test-browser`, `agent-native-audit`, `generate_command`, `changelog`: removed.
- Commands `create-agent-skill`, `heal-skill`: removed; use `superpowers:writing-skills`.
- Command `resolve_parallel`: removed; use `superpowers:dispatching-parallel-agents`.
- Config file `compound-engineering.local.md`: rename it to `py-micro-superpowers.local.md`; 5.0.0 no longer reads it.
- Agents are dispatched as `py-micro-superpowers:<dir>:<name>`; roster entries stay bare names.
- `/setup` no longer writes `plan_review_agents`, `frameworks` or `database`. Older configs may keep these keys; they are ignored.
- `/workflows:review` no longer writes todo files by default; findings are reported inline. Pass `--todos` to write them under `todos/` for `/resolve-todos`.
- Coming from 4.3.x: superpowers 7.1.0 is required, from `obra/superpowers-marketplace` (see the 4.4.0 upgrade notes).
- Run `/setup` to refresh the roster.

## [4.4.0] - 2026-12-21

### Changed
- Synced with superpowers 7.1.0, which is now required.
- `/workflows:review` dispatches the Python reviewer roster itself, in parallel, plus superpowers' baseline reviewer; findings use the new `review-contract` format.
- `/workflows:review` skips `python-lint` and `agent-native-reviewer` in `review_agents` with a note, dispatches project-local agents from `.claude/agents/` listed in `review_agents`, and skips unknown names with a warning.
- Review and research agents are read-only (`disallowedTools: Edit, Write, NotebookEdit`) and honor `<focus_context>`; design and workflow agents are unchanged.
- With `--non-interactive` (pipeline mode) the four workflow commands never ask questions: brainstorm takes the description as the full intent and records its own calls in the spec, and `/workflows:work` pushes and opens the PR without asking. `--services` alone still only skips the service prompt.
- `/workflows:work` runs one executor per per-service plan in wave order, in a single workspace via `using-git-worktrees`.
- `/workflows:work` no longer has `Force parallel`, commits quality-gate changes, no longer takes a screenshot step, and hands shipping to `superpowers:finishing-a-development-branch` (deferred items and rulings go in the PR).
- `/workflows:brainstorm` handles the five 7.1 size outcomes, runs a light gate after build outcomes, and commits the spec split by path.
- `/workflows:plan` per-service plan headers carry Goal/Architecture and the service's whole-suite test command, and the plan file(s) are committed by path so `/workflows:work`'s worktree has them.
- `/workflows:work` stops and reports if the plan is missing from the worktree, falls back to `<runner> pytest` at the repo root when the plan header has no test command, no longer passes `<focus_context>` to superpowers' executors, and resolves its optional reviewer roster like `/workflows:review`.
- `/workflows:review` documents `--services` and `--no-todos` in its argument hint.
- Without `--services`, `--non-interactive` focuses every discovered service.
- `microservice-focus` handles uv workspaces and has one context rule.
- Repository URLs point to weorbitant/py-micro-superpowers.
- `services-pane` 0.1.2 accepts task IDs like A1, 6b, 2.1.

### Added
- `review-contract` skill: shared output format for review agents.
- `--non-interactive` flag on all four workflow commands.
- `scripts/validate.sh` checks 9-17 (versions, frontmatter, skill size, reference integrity, config dir, stale tool names) and a dependency-check test.
- CI runs shellcheck and a non-blocking mod job.

### Fixed
- Dependency check reads `installed_plugins.json`, requires superpowers 7.1.0 and warns via `systemMessage`; optional-tool warnings are dropped.
- `/deepen-plan` keeps research inside tasks, scopes discovery and respects `CLAUDE_CONFIG_DIR`.
- `/reproduce-bug` and `/triage` fixes; stale tool names and agent references replaced; `/report-bug` and `best-practices-researcher` config paths.
- Plugin agents are dispatched by their namespaced name (`py-micro-superpowers:review:<name>`, `:research:`, `:design:`, `:workflow:`); roster entries stay bare names.

### Upgrade notes
- Requires superpowers 7.1.0, which is published in `obra/superpowers-marketplace` (the official marketplace may still serve 7.0.x). Uninstall `superpowers@claude-plugins-official`, then `/plugin marketplace add obra/superpowers-marketplace` and `/plugin install superpowers@superpowers-marketplace`.
- `python-lint` and `agent-native-reviewer` in `review_agents` are now skipped; run `/setup` to refresh the roster.
- Known limitation: `deployment-verification-agent` emits contract findings only in this release (no Go/No-Go checklist; restored in 5.0.0).

## [4.3.1] - 2026-12-21

### Fixed
- `services-pane` 0.1.1:
  - Test results are marked `(stale)` when files change by any means (formatters, hooks,
    other tools), not only through Claude's edits.
  - Test ages refresh every 60 s while the pane is open; the ticker stops when the pane closes.
  - A refresh that a hook refused no longer stalls the pane; an older build can't overwrite a newer one.
  - Start work and Ship are hidden when `/workflows:work` isn't available, and a failed press shows a toast.
  - pytest runs are attributed to a service from absolute paths too.
- `scripts/validate.sh` fails the build on an invalid mod `hooks.json`, and its stale-reference
  guard is case-insensitive.
- README version badge was stuck at 4.2.0.

### Changed
- `mods/services-pane/tsconfig.json` is now committed.
- CHANGELOG header names this plugin.

## [4.3.0] - 2026-11-05

### Added
- `mods/services-pane/`: optional, separately installable mod (early-access mod API)
  that shows monorepo services in a pane: planned vs actual changes, waves, plan
  progress, last test result, with Start work and Ship actions. Listed as a second
  entry in `.claude-plugin/marketplace.json`; install with
  `/plugin install services-pane@py-micro-superpowers`.
- `/workflows:work --no-ship`: run tasks and the Python quality gate, then stop
  before the PR.
- Ship-only run: `/workflows:work <root plan>` when every per-service plan is
  `status: completed` skips execution and goes straight to the quality gate and one PR.
- `/workflows:work` sets `status: completed` on each per-service plan it finishes
  once the quality gate passes.
- `scripts/validate.sh` checks mod manifests and hooks, and runs
  `claude plugin validate` per mod when `claude` is installed.

### Changed
- Per-service plans written by `/workflows:plan` no longer copy the `services:`
  frontmatter, so a per-service run cannot pick up the whole dependency graph.

## [4.2.0] - 2026-11-04

### Added
- `examples/monorepo/`: a demo with three small FastAPI services (`lib-common`,
  `orders`, `payments`) and a walkthrough README for testing the workflow commands
  end to end.
- `scripts/sandbox.sh`: copies the demo into a throwaway git repo (optionally
  `--install` runs `poetry install` per service) and prints the
  `claude --plugin-dir` command to load this checkout.
- CI job `example`: runs the demo's pytest, ruff and mypy on every push.

### Fixed
- `.claude-plugin/marketplace.json` version was stuck at 4.0.0.

## [4.1.0] - 2026-11-04

### Changed
- **Synced with superpowers v7.0.0** (was v6.1.1). superpowers v7.0.0 or later is now required.
- `/workflows:brainstorm` handles brainstorming's new sizing. For a quick task or a
  small change no spec is written, so the per-service spec split and the
  `/workflows:plan` suggestion are skipped. For a project, brainstorming now hands
  control back to the wrapper instead of invoking `writing-plans` itself, so the
  focus gate and the per-service split still run. `<focus_context>` is passed to the
  builder-check subagent.
- `/workflows:plan` stops after the user reviews the plan and chooses an execution
  method. It no longer jumps straight into execution and around the Python quality
  gate. The per-service split now also carries the `**Spec:**` pointer (rewritten to
  the service's spec) and gives each `## Review Focus` item to the service that owns
  it.
- `/workflows:work` supports both upstream executors through a new
  `--method subagent|native` flag (Native = the rebuilt `executing-plans`). The
  per-plan workspace path is documented as `.superpowers/sdd/<plan-basename>/`. The
  test command must run the project's full suite.
- `/workflows:review` sends the reviewers' "Declined to judge" items to the user for
  a decision instead of filing them as todos.
- CI: `actions/checkout@v5`, `actions/setup-python@v6`.

### Fixed
- `scripts/check-dependencies.sh` now honors `CLAUDE_CONFIG_DIR` and symlinked plugin
  directories, and warns when the installed superpowers version is older than 7.0.0.

## [4.0.0] - 2026-07-21

### Changed (BREAKING)
- **Plugin renamed to `py-micro-superpowers`** ("Superpowers for Python
  microservices"). The repository URL is unchanged. Reinstall with
  `/plugin install py-micro-superpowers@py-micro-superpowers`. Command/skill/agent
  prefixes change from `compound-engineering-feat-python:` to `py-micro-superpowers:`.
- **Project config renamed** to `py-micro-superpowers.local.md`. A legacy
  `compound-engineering.local.md` is still read as a fallback, and `/setup`
  migrates it on next run.
- **Agent roster consolidated 32 → 25** (merged overlapping reviewers; no domain
  coverage lost):
  - `django-migration-reviewer` + `data-migration-expert` + `schema-drift-detector`
    → **`migration-reviewer`** (opus): migration safety, data-migration validation,
    and drift detection for both Django and Alembic.
  - `fastapi-sqlalchemy-reviewer` → merged into **`fastapi-reviewer`** (application
    layer + data layer checklists).
  - `python-style-reviewer` + `python-typing-reviewer` → **`python-quality-reviewer`**.
  - `pattern-recognition-specialist` → merged into **`architecture-strategist`**.
  - `figma-design-sync` → merged into **`design-implementation-reviewer`**
    (review-only and iterative fix modes).
  - `framework-docs-researcher` → merged into **`best-practices-researcher`**
    (official docs + community best practices, one output contract).
  Update any `review_agents` rosters in project config to the new names.
- `performance-oracle` refocused on Python: frontend/bundle-size review criteria
  replaced with serialization cost, async event-loop blocking, and memory
  profiling guidance.

### Removed
- Deprecated command shims `/lfg`, `/slfg`, and `/workflows:compound` (deprecated
  since v3.0.0).
- `/deploy-docs` command — it referenced a `plugins/compound-engineering/`
  monorepo layout that does not exist in this repository and could never run.

### Added
- Domain reviewers (12 of 16 review agents) now carry a standing instruction to
  verify uncertain version-specific library behavior against live documentation
  via the bundled context7 MCP server before flagging it, instead of asserting
  from model memory.
- `scripts/validate.sh` + GitHub Actions workflow: CI now enforces frontmatter
  integrity, reference-link resolution, no bare backtick refs, Python script
  compilation, stale-reference guards, and component-count consistency.
- README overhauled: hero banner (SVG), badges, workflow diagram, updated
  agent/command/skill tables.

## [3.0.1] - 2026-07-21

### Changed
- Synced workflow wrappers with superpowers v6.1.1 (plugin was designed against
  v5.1.0): `/workflows:work` now prefers `superpowers:subagent-driven-development`
  when subagents are available (upstream's current guidance) and documents the
  `.superpowers/sdd/` resume workspace; `/workflows:plan` multi-service splitting
  now carries the new `## Global Constraints` header and per-task `**Interfaces:**`
  blocks (upstream plan format) verbatim into every per-service plan.
- Full review-and-improve pass over all 21 skills and 32 agents (six parallel
  audit agents; targeted fixes only).

### Fixed
- Removed all remaining references to the original template's company/author:
  the company-specific example skill (now `my-company-domain`), template
  attributions in CHANGELOG history, and the author's personal R2 bucket
  (`r2:kieran-claude`) in `/feature-video`.
- Ported leftover Ruby/Rails idioms to Python across agents: Bundler commands →
  pip/poetry/uv, rake tasks → management commands, ERB templates → Django/Jinja2,
  Rails console verification → `manage.py shell` (framework-docs-researcher,
  repo-research-analyst, data-migration-expert, deployment-verification-agent,
  figma-design-sync).
- Corrected factually wrong technical guidance: Celery `task_reject_on_worker_lost`
  semantics and beat `one_off` overlap claims; inverted FastAPI `use_cache` advice;
  `TrustedHostMiddleware` scope; PG11+ `ADD COLUMN DEFAULT` lock claims;
  `from __future__ import annotations` "required for <3.11" claim; deprecated
  `typing.Callable`-family imports; schema-drift-detector's non-working
  `git checkout main --` removal commands; self-contradicting PostGIS
  `ST_DWithin` example; django-ninja auth/pagination/test-client APIs;
  `CheckConstraint(check=)` → `condition=`; unwrapped async channel-layer calls
  in sync Channels consumers; invalid `WITH ... MATERIALIZED` SQL syntax;
  broken Celery retry-test pattern; pydantic-settings `SettingsConfigDict`
  imports; deprecated `datetime.utcnow`; `aioredis` → `redis.asyncio` naming and
  deprecated `close()`; GeoAlchemy2 examples modernized to SQLAlchemy 2.0 with
  correct imports; retired Claude model IDs updated to current aliases.
- Skill-spec compliance: `resolve-pr-parallel` frontmatter name matched its
  directory; `setup` and `document-review` descriptions gained the "when to use"
  half; gemini-imagegen scripts linked from SKILL.md and their defaults aligned
  with the documented model/output-format mandates; rclone's orphan
  `check_setup.sh` linked; file-todos broken glob check and `{file}` → `{id}`
  placeholders fixed; vendored the Apache-2.0 `LICENSE.txt` that
  frontend-design's frontmatter already claimed.
- Removed references to skills that don't exist in this plugin (`swiss-design`,
  `react-best-practices`, `every-style-editor`) and fixed stale `docs/plans/`
  paths to `docs/superpowers/plans/`.
- Reviewer agents without a findings format (architecture-strategist,
  pattern-recognition-specialist, data-integrity-guardian) now specify
  severity levels and `file:line` anchors; security-sentinel scan patterns are
  Python-aware; python-lint detects poetry/uv runners; pr-comment-resolver
  documents how to fetch PR comments via `gh`.
- `scripts/check-dependencies.sh` no longer hardcodes the plugin version in its
  warning text.

## [3.0.0] - 2026-05-25

### Changed
- Plugin now requires the `superpowers` plugin as a foundation. All generic workflow
  primitives (brainstorming, planning, execution, review, git worktrees, parallel
  agents, skill writing) are delegated to superpowers; this plugin focuses on
  Python/Django/FastAPI domain value and microservice orchestration.
- Workflow commands rewritten as thin wrappers that delegate to superpowers skills:
  `/workflows:brainstorm` → `superpowers:brainstorming`, `/workflows:plan` →
  `superpowers:writing-plans`, `/workflows:work` → `superpowers:executing-plans`
  (+ Python quality gate), `/workflows:review` → `superpowers:requesting-code-review`.
- Microservice Focus Gate logic extracted from each workflow command into a new
  `microservice-focus` skill.
- Brainstorm artifact paths changed from `docs/brainstorms/` to
  `docs/superpowers/specs/` (and `{service}/docs/superpowers/specs/` in multi-service
  mode), matching superpowers vocabulary ("spec" instead of "brainstorm doc").
- `scripts/check-dependencies.sh` now warns if the superpowers plugin is not detected.
- `<focus_context>` block in `CLAUDE.md` normalized from `connections:` (single line)
  to `dependencies:` (list format), matching the workflow commands and the
  `microservice-focus` skill.

### Removed
- `/workflows:compound` command (knowledge-capture pattern dropped). Deprecation shim
  remains for one major cycle.
- `/lfg` and `/slfg` autonomous pipelines (users orchestrate stages directly).
  Deprecation shims remain for one major cycle.
- 6 skills replaced by superpowers equivalents: `brainstorming`, `git-worktree`,
  `skill-creator`, `create-agent-skills`, `orchestrating-swarms`, and `compound-docs`
  (the last because its only consumer was `/workflows:compound`).
- `learnings-researcher` agent (read from the now-removed `docs/solutions/` pattern).
- Knowledge-compounding pattern (`docs/solutions/`) — historical files in user repos
  remain untouched (and `/workflows:review` still protects them from accidental
  deletion) but are no longer read or written by this plugin.
- `compound` key from `workflow_skills` in `compound-engineering.local.md` schema.
  Existing keys are silently ignored.

### Deprecated
- `/lfg`, `/slfg`, `/workflows:compound` exist as shims that print a migration message
  when invoked. They will be removed entirely in v4.0.0.

### Added
- `microservice-focus` skill consolidating service discovery, `--services` parsing,
  multi-service prompting via `AskUserQuestion`, and `<focus_context>` block construction.

### Migration
- Install superpowers:
  ```
  /plugin marketplace add anthropics/claude-plugins-official
  /plugin install superpowers@claude-plugins-official
  ```
- Replace any `/lfg`, `/slfg`, or `/workflows:compound` invocations with the
  appropriate sequence of `/workflows:brainstorm` → `/workflows:plan` →
  `/workflows:work` → `/workflows:review` (or `superpowers:dispatching-parallel-agents`
  within stages for parallel work).
- Move any documents under `docs/brainstorms/` to `docs/superpowers/specs/` if you
  want them auto-discovered by `/workflows:plan` (path-only rename; no schema change).
- Remove the `compound:` line from your project's `compound-engineering.local.md`
  if present (harmless to leave, but cleaner to drop).

### Summary

32 agents, 18 active commands (+ 3 deprecation shims for one major cycle), 21 skills, 1 MCP server. Requires the `superpowers` plugin.

---

## [2.5.2] - 2026-04-20

### Changed

- **17 subagents now preload relevant skills via `skills:` frontmatter** — Subagents don't inherit skills from the parent conversation ([docs](https://code.claude.com/docs/en/sub-agents)). Review, workflow, and design agents were flying blind when spawned via `Task()` — the `workflow_skills` config only loaded skills into the main command context, never into spawned reviewers. Mapping:
  - `django-reviewer`, `django-migration-reviewer` → `django-patterns`
  - `django-drf-reviewer` → `django-drf`
  - `django-celery-reviewer` → `django-async`
  - `fastapi-reviewer` → `fastapi-patterns`
  - `fastapi-sqlalchemy-reviewer` → `fastapi-sqlalchemy`
  - `postgresql-reviewer`, `schema-drift-detector` → `postgresql-patterns`
  - `postgis-reviewer` → `postgis-patterns`
  - `pytest-reviewer`, `bug-reproduction-validator` → `pytest-patterns`
  - `python-style-reviewer`, `python-lint` → `python-style`
  - `python-typing-reviewer` → `python-typing`
  - `design-implementation-reviewer`, `design-iterator`, `figma-design-sync` → `frontend-design`
- Deliberately skipped for 16 agents (architecture-strategist, security-sentinel, performance-oracle, research agents, etc.) — their scope spans multiple frameworks or is principle-based, so preloading any single pattern skill would bias focus.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.5.1] - 2026-04-20

### Removed

- **`.cursor-plugin/` directory** — Stale config (last updated at 2.2.0 while the Claude plugin advanced to 2.5.0). Not referenced anywhere else in the repo.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.5.0] - 2026-04-20

### Changed

- **Model tier assignments for all 26 skills** — Added `model:` frontmatter to every SKILL.md using a 3-tier strategy that mirrors the agent tiering from 2.4.0:
  - **Opus** (8 skills): `orchestrating-swarms`, `compound-docs`, `agent-native-architecture`, `create-agent-skills`, `brainstorming`, `document-review`, `skill-creator`, `frontend-design` — high-reasoning design, orchestration, and synthesis work
  - **Sonnet** (7 skills): `commit`, `setup`, `git-worktree`, `agent-browser`, `gemini-imagegen`, `resolve-pr-parallel`, `file-todos` — task execution requiring understanding
  - **Haiku** (11 skills): all `*-patterns` skills (`django-*`, `fastapi-*`, `postgresql-*`, `postgis-*`, `pytest-*`), `python-style`, `python-typing`, `rclone` — reference lookups and mechanical pattern matching
- **SKILL.md files optimized via progressive disclosure** — Total skill content reduced from 6,295 → 3,017 lines (52% reduction), with every SKILL.md now under 230 lines. Heavy reference material moved into `references/` subfolders per the [official skills spec](https://code.claude.com/docs/en/skills):
  - **`orchestrating-swarms`**: 1,715 → 91 lines. Split 16 H2 sections into 9 reference files (`architecture`, `spawning`, `teammate-operations`, `task-system`, `message-formats`, `patterns`, `workflows`, `backends`, `error-handling`).
  - **`compound-docs`**: 518 → 91 lines. Moved 7-step process detail and example scenario into `references/process.md` and `references/example.md`.
  - **`agent-native-architecture`**: 435 → 188 lines. Extracted core principles and anti-patterns into new reference files; SKILL.md now acts as a router.
  - **`commit`**: 295 → 162 lines. Emoji lookup tables moved to `references/emoji-table.md`.
  - **`setup`**: 296 → 103 lines. Stack detection rules and agent computation moved to `references/stack-detection.md`.
  - **`git-worktree`**: 302 → 86 lines. Commands, troubleshooting, and technical details moved to `references/commands.md`.
  - **`create-agent-skills`**: 275 → 139 lines. Detailed workflows already live in `workflows/`; SKILL.md now links to them plus reference material.
  - **`file-todos`**: 252 → 101 lines. Workflows and command cheat-sheet moved to `references/workflows.md`.
  - **`gemini-imagegen`**: 237 → 69 lines. Code examples consolidated into `references/examples.md`.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.4.1] - 2026-04-10

### Fixed

- **`compound-docs` skill** — Solution docs now write to `{service}/docs/solutions/` when the fix applies to a single service, root `docs/solutions/` for cross-service or no-service-context. Previously the per-service path was commented out and always fell through to root.
- **`learnings-researcher` agent** — Search patterns updated to use `**/docs/solutions/**/*.md` globs, finding solutions in both root and per-service directories.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.4.0] - 2026-04-08

### Changed

- **`/workflows:work` Phase 2 runs on Sonnet sub-agent** — Implementation/coding phase now spawns as a Sonnet sub-agent instead of running on the parent model. Opus orchestrates (Phase 1 planning, Phase 3 quality gate, Phase 4 shipping), Sonnet executes the code. All plan context, tasks, and conventions are passed into the sub-agent prompt.
- **3-tier model strategy for all 33 agents** — Replaced blanket `inherit` model with cost-optimized tier assignments:
  - **Opus** (7 agents): `architecture-strategist`, `spec-flow-analyzer`, `security-sentinel`, `deployment-verification-agent`, `data-integrity-guardian`, `data-migration-expert`, `performance-oracle` — high-stakes planning, security, and architectural decisions
  - **Sonnet** (22 agents): All domain reviewers (Django, FastAPI, DRF, Celery, PostgreSQL, PostGIS), research agents, design agents, `pr-comment-resolver`, `bug-reproduction-validator` — code review and analysis requiring understanding
  - **Haiku** (4 agents): `python-lint`, `learnings-researcher` (unchanged), plus `schema-drift-detector`, `python-style-reviewer` — mechanical pattern matching and style checks

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.3.1] - 2026-04-01

### Fixed

- **`/reproduce-bug` command** — Complete rewrite. All 7 Playwright MCP tool calls were non-functional since v2.25.0 (Playwright removal). Now uses `agent-browser` CLI. Replaced stale `rails-console-explorer` agent with actual research agents.
- **`schema-drift-detector` agent** — Complete rewrite. Was entirely Rails `schema.rb`-specific. Now detects Django migration drift and Alembic revision drift with Python-appropriate commands and examples.
- **`compound-docs` skill** — Rewrote `schema.yaml`, `yaml-schema.md`, and `resolution-template.md`. Replaced all Rails component enums (`rails_model`, `rails_controller`, `Sidekiq`, `Stimulus`, `Turbo`) with Python equivalents (`django_model`, `django_view`, `celery_task`, `pydantic_model`, etc.). Fixed backtick references to use proper markdown links. Updated example scenario from Rails `includes(:emails)` to Django `select_related`/`prefetch_related`.
- **`/generate_command`** — Replaced `bin/rails test` → `poetry run pytest`, `bundle exec standardrb` → `ruff check .`, `Playwright` → `agent-browser`.
- **`/test-browser`** — Replaced Rails file-to-route mapping with Python patterns (`views.py`, `urls.py`, `serializers.py`). Updated dev server examples to Django/FastAPI.
- **`/feature-video`** — Same route mapping and dev server fix as `/test-browser`.
- **`/workflows:work`** — Replaced `bin/dev` with Django/FastAPI dev server commands.
- **`/workflows:review`** — Removed stale "Playwright MCP or" reference.
- **`/triage`** — Replaced Rails concern example with Django view using `transaction.atomic()`.
- **`orchestrating-swarms` skill** — Replaced `.rb` file paths and `ActiveRecord` references with Python equivalents.
- **`file-todos` skill** — Replaced Rails model references and `.rb` file paths with Python equivalents.
- **`learnings-researcher` agent** — Updated component and root_cause enum values to match new Python schema.
- **`deployment-verification-agent`** — `rake data:backfill` → `python manage.py backfill_data`.
- **`security-sentinel`** — "Strong parameters" → "Request data validation and serializer field restrictions".
- **`figma-design-sync` agent** — "Playwright MCPs" → "agent-browser CLI".
- **README.md** — Complete rewrite with Quick Start, workflow explanation, microservice docs, and How It Works section.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.3.0] - 2026-03-31

### Added

- **Extensible workflow skills** — New `workflow_skills` key in `compound-engineering.local.md` YAML frontmatter. Maps workflow command names to lists of additional skills loaded at the start of each workflow. Fully additive — project-specific skills load alongside each command's built-in skills.
- **`setup` skill** — New "Workflow Skills" configuration step. Auto-configures framework/database skills per workflow based on detected stack, or allows per-workflow customization.

### Removed

- **`focus` skill** — Deleted `skills/focus/SKILL.md`. Microservice context-loading logic remains inline in each workflow command's Focus Gate section. Use `--services` argument or let auto-detection handle multi-service repos.

### Changed

- **All 5 workflow commands** (`brainstorm`, `plan`, `review`, `work`, `compound`) — Each now reads `workflow_skills.<command>` from `compound-engineering.local.md` and loads listed skills before execution.
- **`/workflows:brainstorm`**, **`/workflows:plan`** — Removed references to deleted `focus` skill; inline focus gate steps are self-contained.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.2.1] - 2026-03-30

### Fixed

- **`/workflows:brainstorm`** — Focus context now loads full service descriptions, tech stacks, internal dependencies, and structure instead of passing only service names and paths. Sub-agents receive rich context to make stack-aware decisions.
- **`/workflows:plan`** — Same rich focus context enrichment. Planning now accounts for each service's architecture when designing tasks and choosing implementation approaches.
- **`/workflows:work`** — Multi-service execution now loads full service context, shows service descriptions in execution plan, and enforces stack-aware execution per service.
- **`/workflows:work`** — Phase 2 incremental commits now require a mandatory test-and-fix loop: run tests → fix failures → commit → handle pre-commit hook failures → re-run tests → retry. Never commits with failing tests.
- **`/workflows:work`** — Phase 3 is now a mandatory Quality Gate that blocks Phase 4. Full test suite, linting, and pre-commit hooks must all pass before shipping. Includes a fix-and-rerun cycle.
- **`/workflows:work`** — Phase 4 now explicitly requires Phase 3 to have passed and includes guidance for handling pre-commit failures during final commit.

### Summary

- 33 agents, 21 commands, 27 skills, 1 MCP server

---

## [2.2.0] - 2026-03-27

### Added

- **`focus` skill** — Set working context to specific microservices/libraries in a monorepo. Discovers services by `pyproject.toml` presence, resolves short names, loads context (README, deps, structure), detects internal dependencies. Composable with platform-template conventions (`.claude/prompt.md`).
- **Microservice mode** for all workflow commands — Opt-in multi-service support activated by `/focus` + `services:` YAML in plan frontmatter. Without these, all workflows behave identically to single-service mode.

### Changed

- **`/workflows:brainstorm`** — Added focus gate, `--services` argument for pipeline mode, `<focus_context>` propagation to sub-agents. Brainstorm output includes `services:` section for plan detection.
- **`/workflows:plan`** — Added focus gate, multi-service brainstorm detection, `services:` YAML in plan frontmatter with dependency graph, per-service plan file output for cross-service features.
- **`/workflows:compound`** — Per-service solution routing. Writes to `{service}/docs/solutions/` or root for cross-service. Added `service:` field to solution YAML frontmatter.
- **`/workflows:work`** — Dependency-aware execution via `services:` YAML. Default sequential in topological order. Parallel opt-in with Task system orchestration. Pipeline mode auto-confirms execution order.
- **`/workflows:review`** — Auto-detects changed services from PR diff. Runs review agents per service independently with per-service `compound-engineering.local.md` support.
- **`CLAUDE.md`** — Added Microservice Mode section with `<focus_context>` block convention, pipeline mode docs, and doc output table.

### Summary

- 33 agents, 21 commands, 27 skills, 1 MCP server

---

## [2.1.2] - 2026-03-19

### Fixed

- **`workflows:plan` command** — Replaced Ruby code examples (`test.rb`, `user_service.rb`) with Python equivalents in plan templates. A Python-focused plugin should not contain Ruby examples.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.1.1] - 2026-02-22

### Added

- **SessionStart dependency check hook** — On session start, checks if optional external tools (`agent-browser`, `rclone`) are installed and warns the user with install instructions if missing. Prevents confusion when browser automation or cloud upload features fail silently.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.1.0] - 2026-02-20

### Added

- **`commit` skill** — Analyze uncommitted changes, group into logical units, and create conventional commits with gitmoji emojis. Supports amend detection, pre-commit hook handling, multi-group staging, and interactive confirmation. Adapted from an internal service template.

### Removed

- **`kieran-python-reviewer` agent** — Redundant with `python-style-reviewer` (which covers the same concerns with more detail and structured output). Testability checks are covered by `pytest-reviewer`.

### Changed

- **`python-style` skill** — Added emoji prefix table to logging section with 10 common emojis mapped to usage patterns. Fixed all logger examples across SKILL.md and conventions.md to include emoji prefixes.

### Summary

- 33 agents, 21 commands, 26 skills, 1 MCP server

---

## [2.0.0] - 2026-02-20

### Breaking Changes

- **Full Python specialization** — Removed all Ruby/Rails, TypeScript, and JavaScript-specific components
- **Removed agents:** dhh-rails-reviewer, kieran-rails-reviewer, kieran-typescript-reviewer, julik-frontend-races-reviewer, lint (Ruby), ankane-readme-writer, every-style-editor
- **Removed skills:** dhh-rails-style, dspy-ruby, andrew-kane-gem-writer, every-style-editor
- **Removed commands:** /test-xcode

### Added

- **`python-style` skill** — PEP 8 + project conventions with reference docs
- **`python-typing` skill** — Type hints and Pydantic v2 patterns
- **`django-patterns` skill** — Models, views, admin, signals, middleware, Django Ninja
- **`django-drf` skill** — Django REST Framework serializers, viewsets, permissions
- **`django-async` skill** — Celery tasks and Django Channels
- **`fastapi-patterns` skill** — Routes, DI, async patterns, auth
- **`fastapi-sqlalchemy` skill** — SQLAlchemy 2.0 async and Alembic migrations
- **`pytest-patterns` skill** — Fixtures, mocking, parametrize, async testing
- **`postgresql-patterns` skill** — Schema design, query optimization, monitoring
- **`postgis-patterns` skill** — Spatial queries, GeoDjango, GeoAlchemy2
- **`python-style-reviewer` agent** — PEP 8 and convention compliance review
- **`python-typing-reviewer` agent** — Type hint and Pydantic model review
- **`django-reviewer` agent** — Django core patterns review (9-section checklist)
- **`django-drf-reviewer` agent** — DRF API review (8-section checklist)
- **`django-celery-reviewer` agent** — Celery task design review (9-section checklist)
- **`django-migration-reviewer` agent** — Migration safety review (9-section checklist)
- **`fastapi-reviewer` agent** — FastAPI architecture review (10-section checklist)
- **`fastapi-sqlalchemy-reviewer` agent** — SQLAlchemy integration review (8-section checklist)
- **`pytest-reviewer` agent** — Test quality review (10-section checklist)
- **`postgresql-reviewer` agent** — Database performance review (10-section checklist)
- **`postgis-reviewer` agent** — Spatial data review (8-section checklist)
- **`python-lint` agent** — ruff linting/formatting and mypy type checking (model: haiku)

### Changed

- **`setup` skill** — Rewritten for Python-only stack detection (Django, FastAPI, DRF, Celery, SQLAlchemy, PostgreSQL, PostGIS, Pydantic)
- **`/workflows:review`** — Updated for Python agents, Django/Alembic migration detection, removed iOS testing
- **`/workflows:work`** — Updated test/lint commands for pytest and ruff/mypy
- **`agent-native-architecture` skill** — Reviewed and confirmed language-agnostic (no changes needed)

### Summary

- 34 agents, 21 commands, 25 skills, 1 MCP server

---

## Upstream (pre-fork)

Entries below are from the upstream Compound Engineering plugin, before the Python fork's
2.0.0 (2026-02-20). Their version numbers are upstream's own sequence and predate this plugin.

### [2.35.1] - 2026-02-18

#### Changed

- **`/workflows:work` system-wide test check** — Added "System-Wide Test Check" to the task execution loop. Before marking a task done, forces five questions: what callbacks/middleware fire when this runs? Do tests exercise the real chain or just mocked isolation? Can failure leave orphaned state? What other interfaces need the same change? Do error strategies align across layers? Includes skip criteria for leaf-node changes. Also added integration test guidance to the "Test Continuously" section.
- **`/workflows:plan` system-wide impact templates** — Added "System-Wide Impact" section to MORE and A LOT plan templates (interaction graph, error propagation, state lifecycle, API surface parity, integration test scenarios) as lightweight prompts to flag risks during planning.

---

### [2.35.0] - 2026-02-17

#### Fixed

- **`/lfg` and `/slfg` first-run failures** — Made ralph-loop step optional with graceful fallback when `ralph-wiggum` skill is not installed (#154). Added explicit "do not stop" instruction across all steps (#134).
- **`/workflows:plan` not writing file in pipeline** — Added mandatory "Write Plan File" step with explicit Write tool instructions before Post-Generation Options. The file is now always written to disk before any interactive prompts (#155). Also adds pipeline-mode note to skip AskUserQuestion calls when invoked from LFG/SLFG (#134).
- **Agent namespace typo in `/workflows:plan`** — `Task spec-flow-analyzer(...)` now uses the full qualified name `Task compound-engineering:workflow:spec-flow-analyzer(...)` to prevent Claude from prepending the wrong `workflows:` prefix (#193).

---

### [2.34.0] - 2026-02-14

#### Added

- **Gemini CLI target** — New converter target for [Gemini CLI](https://github.com/google-gemini/gemini-cli). Install with `--to gemini` to convert agents to `.gemini/skills/*/SKILL.md`, commands to `.gemini/commands/*.toml` (TOML format with `description` + `prompt`), and MCP servers to `.gemini/settings.json`. Skills pass through unchanged (identical SKILL.md standard). Namespaced commands create directory structure (`workflows:plan` → `commands/workflows/plan.toml`). 29 new tests. (upstream [#190](https://github.com/EveryInc/compound-engineering-plugin/pull/190))

---

### [2.33.1] - 2026-02-13

#### Changed

- **`/workflows:plan` command** - All plan templates now include `status: active` in YAML frontmatter. Plans are created with `status: active` and marked `status: completed` when work finishes.
- **`/workflows:work` command** - Phase 4 now updates plan frontmatter from `status: active` to `status: completed` after shipping. Agents can grep for status to distinguish current vs historical plans.

---

### [2.33.0] - 2026-02-12

#### Added

- **`setup` skill** — Interactive configurator for review agents
  - Auto-detects project type (Rails, Python, TypeScript, etc.)
  - Two paths: "Auto-configure" (one click) or "Customize" (pick stack, focus areas, depth)
  - Writes `compound-engineering.local.md` in project root (tool-agnostic — works for Claude, Codex, OpenCode)
  - Invoked automatically by `/workflows:review` when no settings file exists
- **`learnings-researcher` in `/workflows:review`** — Always-run agent that searches `docs/solutions/` for past issues related to the PR
- **`schema-drift-detector` wired into `/workflows:review`** — Conditional agent for PRs with migrations

#### Changed

- **`/workflows:review`** — Now reads review agents from `compound-engineering.local.md` settings file. Falls back to invoking setup skill if no file exists.
- **`/workflows:work`** — Review agents now configurable via settings file
- **`/release-docs` command** — Moved from plugin to local `.claude/commands/` (repo maintenance, not distributed)

#### Removed

- **`/technical_review` command** — Superseded by configurable review agents

---

### [2.32.0] - 2026-02-11

#### Added

- **Factory Droid target** — New converter target for [Factory Droid](https://docs.factory.ai). Install with `--to droid` to output agents, commands, and skills to `~/.factory/`. Includes tool name mapping (Claude → Factory), namespace prefix stripping, Task syntax conversion, and agent reference rewriting. 13 new tests (9 converter + 4 writer). (upstream [#174](https://github.com/EveryInc/compound-engineering-plugin/pull/174))

---

### [2.31.1] - 2026-02-09

#### Changed

- **`dspy-ruby` skill** — Complete rewrite to DSPy.rb v0.34.3 API: `.call()` / `result.field` patterns, `T::Enum` classes, `DSPy::Tools::Base` / `Toolset`. Added events system, lifecycle callbacks, fiber-local LM context, GEPA optimization, evaluation framework, typed context pattern, BAML/TOON schema formats, storage system, score reporting, RubyLLM adapter. 5 reference files (2 new: toolsets, observability), 3 asset templates rewritten.

### [2.31.0] - 2026-02-08

#### Added

- **`document-review` skill** — Brainstorm and plan refinement through structured review ([@Trevin Chow](https://github.com/trevin))
- **`/sync` command** — Sync Claude Code personal config across machines ([@Terry Li](https://github.com/terryli))

#### Changed

- **Context token optimization (79% reduction)** — Plugin was consuming 316% of the context description budget, causing Claude Code to silently exclude components. Now at 65% with room to grow:
  - All 29 agent descriptions trimmed from ~1,400 to ~180 chars avg (examples moved to agent body)
  - 18 manual commands marked `disable-model-invocation: true` (side-effect commands like `/lfg`, `/deploy-docs`, `/triage`, etc.)
  - 6 manual skills marked `disable-model-invocation: true` (`orchestrating-swarms`, `git-worktree`, `skill-creator`, `compound-docs`, `file-todos`, `resolve-pr-parallel`)
- **git-worktree**: Remove confirmation prompt for worktree creation ([@Sam Xie](https://github.com/samxie))
- **Prevent subagents from writing intermediary files** in compound workflow ([@Trevin Chow](https://github.com/trevin))

#### Fixed

- Fix crash when hook entries have no matcher ([@Roberto Mello](https://github.com/robertomello))
- Fix git-worktree detection where `.git` is a file, not a directory ([@David Alley](https://github.com/davidalley))
- Backup existing config files before overwriting in sync ([@Zac Williams](https://github.com/zacwilliams))
- Note new repository URL ([@Aarni Koskela](https://github.com/aarnikoskela))
- Plugin component counts corrected: 29 agents, 24 commands, 18 skills

---

### [2.30.0] - 2026-02-05

#### Added

- **`orchestrating-swarms` skill** - Comprehensive guide to multi-agent orchestration
  - Covers primitives: Agent, Team, Teammate, Leader, Task, Inbox, Message, Backend
  - Documents two spawning methods: subagents vs teammates
  - Explains all 13 TeammateTool operations
  - Includes orchestration patterns: Parallel Specialists, Pipeline, Self-Organizing Swarm
  - Details spawn backends: in-process, tmux, iterm2
  - Provides complete workflow examples
- **`/slfg` command** - Swarm-enabled variant of `/lfg` that uses swarm mode for parallel execution

#### Changed

- **`/workflows:work` command** - Added optional Swarm Mode section for parallel execution with coordinated agents

---

### [2.29.0] - 2026-02-04

#### Added

- **`schema-drift-detector` agent** - Detects unrelated schema.rb changes in PRs
  - Compares schema.rb diff against migrations in the PR
  - Catches columns, indexes, and tables from other branches
  - Prevents accidental inclusion of local database state
  - Provides clear fix instructions (checkout + migrate)
  - Essential pre-merge check for any PR with database changes

---

### [2.28.0] - 2026-01-21

#### Added

- **`/workflows:brainstorm` command** - Guided ideation flow to expand options quickly (#101)

#### Changed

- **`/workflows:plan` command** - Smarter research decision logic before deep dives (#100)
- **Research checks** - Mandatory API deprecation validation in research flows (#102)
- **Docs** - Call out experimental OpenCode/Codex providers and install defaults
- **CLI defaults** - `install` pulls from GitHub by default and writes OpenCode/Codex output to global locations

#### Merged PRs

- upstream [#102](https://github.com/EveryInc/compound-engineering-plugin/pull/102) feat(research): add mandatory API deprecation validation
- upstream [#101](https://github.com/EveryInc/compound-engineering-plugin/pull/101) feat: Add /workflows:brainstorm command and skill
- upstream [#100](https://github.com/EveryInc/compound-engineering-plugin/pull/100) feat(workflows:plan): Add smart research decision logic

#### Contributors

Huge thanks to the community contributors who made this release possible! 🙌

- **[@tmchow](https://github.com/tmchow)** - Brainstorm workflow, research decision logic (2 PRs)
- **[@jaredmorgenstern](https://github.com/jaredmorgenstern)** - API deprecation validation

---

### [2.27.0] - 2026-01-20

#### Added

- **`/workflows:plan` command** - Interactive Q&A refinement phase (#88)
  - After generating initial plan, now offers to refine with targeted questions
  - Asks up to 5 questions about ambiguous requirements, edge cases, or technical decisions
  - Incorporates answers to strengthen the plan before finalization

#### Changed

- **`/workflows:work` command** - Incremental commits and branch safety (#93)
  - Now commits after each completed task instead of batching at end
  - Added branch protection checks before starting work
  - Better progress tracking with per-task commits

#### Fixed

- **`dhh-rails-style` skill** - Fixed broken markdown table formatting (#96)
- **Documentation** - Updated hardcoded year references from 2025 to 2026 (#86, #91)

#### Contributors

Huge thanks to the community contributors who made this release possible! 🙌

- **[@tmchow](https://github.com/tmchow)** - Interactive Q&A for plans, incremental commits, year updates (3 PRs!)
- **[@ashwin47](https://github.com/ashwin47)** - Markdown table fix
- **[@rbouschery](https://github.com/rbouschery)** - Documentation year update

#### Summary

- 27 agents, 23 commands, 14 skills, 1 MCP server

---

### [2.26.5] - 2026-01-18

#### Changed

- **`/workflows:work` command** - Now marks off checkboxes in plan document as tasks complete
  - Added step to update original plan file (`[ ]` → `[x]`) after each task
  - Ensures no checkboxes are left unchecked when work is done
  - Keeps plan as living document showing progress

---

### [2.26.4] - 2026-01-15

#### Changed

- **`/workflows:work` command** - PRs now include Compound Engineered badge
  - Updated PR template to include badge at bottom linking to plugin repo
  - Added badge requirement to quality checklist
  - Badge provides attribution and link to the plugin that created the PR

---

### [2.26.3] - 2026-01-14

#### Changed

- **`design-iterator` agent** - Now auto-loads design skills at start of iterations
  - Added "Step 0: Discover and Load Design Skills (MANDATORY)" section
  - Discovers skills from ~/.claude/skills/, .claude/skills/, and plugin cache
  - Maps user context to relevant skills (Swiss design → swiss-design skill, etc.)
  - Reads SKILL.md files to load principles into context before iterating
  - Extracts key principles: grid specs, typography rules, color philosophy, layout principles
  - Skills are applied throughout ALL iterations for consistent design language

---

### [2.26.2] - 2026-01-14

#### Changed

- **`/test-browser` command** - Clarified to use agent-browser CLI exclusively
  - Added explicit "CRITICAL: Use agent-browser CLI Only" section
  - Added warning: "DO NOT use Chrome MCP tools (mcp__claude-in-chrome__*)"
  - Added Step 0: Verify agent-browser installation before testing
  - Added full CLI reference section at bottom
  - Added Next.js route mapping patterns

---

### [2.26.1] - 2026-01-14

#### Changed

- **`best-practices-researcher` agent** - Now checks skills before going online
  - Phase 1: Discovers and reads relevant SKILL.md files from plugin, global, and project directories
  - Phase 2: Only goes online for additional best practices if skills don't provide enough coverage
  - Phase 3: Synthesizes all findings with clear source attribution (skill-based > official docs > community)
  - Skill mappings: Rails → dhh-rails-style, Frontend → frontend-design, AI → agent-native-architecture, etc.
  - Prioritizes curated skill knowledge over external sources for trivial/common patterns

---

### [2.26.0] - 2026-01-14

#### Added

- **`/lfg` command** - Full autonomous engineering workflow
  - Orchestrates complete feature development from plan to PR
  - Runs: plan → deepen-plan → work → review → resolve todos → test-browser → feature-video
  - Uses ralph-loop for autonomous completion
  - Migrated from local command, updated to use `/test-browser` instead of `/playwright-test`

#### Summary

- 27 agents, 21 commands, 14 skills, 1 MCP server

---

### [2.25.0] - 2026-01-14

#### Added

- **`agent-browser` skill** - Browser automation using Vercel's agent-browser CLI
  - Navigate, click, fill forms, take screenshots
  - Uses ref-based element selection (simpler than Playwright)
  - Works in headed or headless mode

#### Changed

- **Replaced Playwright MCP with agent-browser** - Simpler browser automation across all browser-related features:
  - `/test-browser` command - Now uses agent-browser CLI with headed/headless mode option
  - `/feature-video` command - Uses agent-browser for screenshots
  - `design-iterator` agent - Browser automation via agent-browser
  - `design-implementation-reviewer` agent - Screenshot comparison
  - `figma-design-sync` agent - Design verification
  - `bug-reproduction-validator` agent - Bug reproduction
  - `/review` workflow - Screenshot capabilities
  - `/work` workflow - Browser testing

- **`/test-browser` command** - Added "Step 0" to ask user if they want headed (visible) or headless browser mode

#### Removed

- **Playwright MCP server** - Replaced by agent-browser CLI (simpler, no MCP overhead)
- **`/playwright-test` command** - Renamed to `/test-browser`

#### Summary

- 27 agents, 20 commands, 14 skills, 1 MCP server

---

### [2.23.2] - 2026-01-09

#### Changed

- **`/reproduce-bug` command** - Enhanced with Playwright visual reproduction:
  - Added Phase 2 for visual bug reproduction using browser automation
  - Step-by-step guide for navigating to affected areas
  - Screenshot capture at each reproduction step
  - Console error checking
  - User flow reproduction with clicks, typing, and snapshots
  - Better documentation structure with 4 clear phases

#### Summary

- 27 agents, 21 commands, 13 skills, 2 MCP servers

---

### [2.23.1] - 2026-01-08

#### Changed

- **Agent model inheritance** - All 26 agents now use `model: inherit` so they match the user's configured model. Only `lint` keeps `model: haiku` for cost efficiency. (fixes #69)

#### Summary

- 27 agents, 21 commands, 13 skills, 2 MCP servers

---

### [2.23.0] - 2026-01-08

#### Added

- **`/agent-native-audit` command** - Comprehensive agent-native architecture review
  - Launches 8 parallel sub-agents, one per core principle
  - Principles: Action Parity, Tools as Primitives, Context Injection, Shared Workspace, CRUD Completeness, UI Integration, Capability Discovery, Prompt-Native Features
  - Each agent produces specific score (X/Y format with percentage)
  - Generates summary report with overall score and top 10 recommendations
  - Supports single principle audit via argument

#### Summary

- 27 agents, 21 commands, 13 skills, 2 MCP servers

---

### [2.22.0] - 2026-01-05

#### Added

- **`rclone` skill** - Upload files to S3, Cloudflare R2, Backblaze B2, and other cloud storage providers

#### Changed

- **`/feature-video` command** - Enhanced with:
  - Better ffmpeg commands for video/GIF creation (proper scaling, framerate control)
  - rclone integration for cloud uploads
  - Screenshot copying to project folder
  - Improved upload options workflow

#### Summary

- 27 agents, 20 commands, 13 skills, 2 MCP servers

---

### [2.21.0] - 2026-01-05

#### Fixed

- Version history cleanup after merge conflict resolution

#### Summary

This release consolidates all recent work:
- `/feature-video` command for recording PR demos
- `/deepen-plan` command for enhanced planning
- `create-agent-skills` skill rewrite (official spec compliance)
- `agent-native-architecture` skill major expansion
- `dhh-rails-style` skill consolidation (merged dhh-ruby-style)
- 27 agents, 20 commands, 12 skills, 2 MCP servers

---

### [2.20.0] - 2026-01-05

#### Added

- **`/feature-video` command** - Record video walkthroughs of features using Playwright

#### Changed

- **`create-agent-skills` skill** - Complete rewrite to match Anthropic's official skill specification

#### Removed

- **`dhh-ruby-style` skill** - Merged into `dhh-rails-style` skill

---

### [2.19.0] - 2025-12-31

#### Added

- **`/deepen-plan` command** - Power enhancement for plans. Takes an existing plan and runs parallel research sub-agents for each major section to add:
  - Best practices and industry patterns
  - Performance optimizations
  - UI/UX improvements (if applicable)
  - Quality enhancements and edge cases
  - Real-world implementation examples

  The result is a deeply grounded, production-ready plan with concrete implementation details.

#### Changed

- **`/workflows:plan` command** - Added `/deepen-plan` as option 2 in post-generation menu. Added note: if running with ultrathink enabled, automatically run deepen-plan for maximum depth.

### [2.18.0] - 2025-12-25

#### Added

- **`agent-native-architecture` skill** - Added **Dynamic Capability Discovery** pattern and **Architecture Review Checklist**:

  **New Patterns in mcp-tool-design.md:**
  - **Dynamic Capability Discovery** - For external APIs (HealthKit, HomeKit, GraphQL), build a discovery tool (`list_*`) that returns available capabilities at runtime, plus a generic access tool that takes strings (not enums). The API validates, not your code. This means agents can use new API capabilities without code changes.
  - **CRUD Completeness** - Every entity the agent can create must also be readable, updatable, and deletable. Incomplete CRUD = broken action parity.

  **New in SKILL.md:**
  - **Architecture Review Checklist** - Pushes reviewer findings earlier into the design phase. Covers tool design (dynamic vs static, CRUD completeness), action parity (capability map, edit/delete), UI integration (agent → UI communication), and context injection.
  - **Option 11: API Integration** - New intake option for connecting to external APIs like HealthKit, HomeKit, GraphQL
  - **New anti-patterns:** Static Tool Mapping (building individual tools for each API endpoint), Incomplete CRUD (create-only tools)
  - **Tool Design Criteria** section added to success criteria checklist

  **New in shared-workspace-architecture.md:**
  - **iCloud File Storage for Multi-Device Sync** - Use iCloud Documents for your shared workspace to get free, automatic multi-device sync without building a sync layer. Includes implementation pattern, conflict handling, entitlements, and when NOT to use it.

#### Philosophy

This update codifies a key insight for **agent-native apps**: when integrating with external APIs where the agent should have the same access as the user, use **Dynamic Capability Discovery** instead of static tool mapping. Instead of building `read_steps`, `read_heart_rate`, `read_sleep`... build `list_health_types` + `read_health_data(dataType: string)`. The agent discovers what's available, the API validates the type.

Note: This pattern is specifically for agent-native apps following the "whatever the user can do, the agent can do" philosophy. For constrained agents with intentionally limited capabilities, static tool mapping may be appropriate.

---

### [2.17.0] - 2025-12-25

#### Enhanced

- **`agent-native-architecture` skill** - Major expansion based on real-world learnings from building the Every Reader iOS app. Added 5 new reference documents and expanded existing ones:

  **New References:**
  - **dynamic-context-injection.md** - How to inject runtime app state into agent system prompts. Covers context injection patterns, what context to inject (resources, activity, capabilities, vocabulary), implementation patterns for Swift/iOS and TypeScript, and context freshness.
  - **action-parity-discipline.md** - Workflow for ensuring agents can do everything users can do. Includes capability mapping templates, parity audit process, PR checklists, tool design for parity, and context parity guidelines.
  - **shared-workspace-architecture.md** - Patterns for agents and users working in the same data space. Covers directory structure, file tools, UI integration (file watching, shared stores), agent-user collaboration patterns, and security considerations.
  - **agent-native-testing.md** - Testing patterns for agent-native apps. Includes "Can Agent Do It?" tests, the Surprise Test, automated parity testing, integration testing, and CI/CD integration.
  - **mobile-patterns.md** - Mobile-specific patterns for iOS/Android. Covers background execution (checkpoint/resume), permission handling, cost-aware design (model tiers, token budgets, network awareness), offline handling, and battery awareness.

  **Updated References:**
  - **architecture-patterns.md** - Added 3 new patterns: Unified Agent Architecture (one orchestrator, many agent types), Agent-to-UI Communication (shared data store, file watching, event bus), and Model Tier Selection (fast/balanced/powerful).

  **Updated Skill Root:**
  - **SKILL.md** - Expanded intake menu (now 10 options including context injection, action parity, shared workspace, testing, mobile patterns). Added 5 new agent-native anti-patterns (Context Starvation, Orphan Features, Sandbox Isolation, Silent Actions, Capability Hiding). Expanded success criteria with agent-native and mobile-specific checklists.

- **`agent-native-reviewer` agent** - Significantly enhanced with comprehensive review process covering all new patterns. Now checks for action parity, context parity, shared workspace, tool design (primitives vs workflows), dynamic context injection, and mobile-specific concerns. Includes detailed anti-patterns, output format template, quick checks ("Write to Location" test, Surprise test), and mobile-specific verification.

#### Philosophy

These updates operationalize a key insight from building agent-native mobile apps: **"The agent should be able to do anything the user can do, through tools that mirror UI capabilities, with full context about the app state."** The failure case that prompted these changes: an agent asked "what reading feed?" when a user said "write something in my reading feed"—because it had no `publish_to_feed` tool and no context about what "feed" meant.

### [2.16.0] - 2025-12-21

#### Enhanced

- **`dhh-rails-style` skill** - Massively expanded reference documentation incorporating patterns from Marc Köhlbrugge's Unofficial 37signals Coding Style Guide:
  - **controllers.md** - Added authorization patterns, rate limiting, Sec-Fetch-Site CSRF protection, request context concerns
  - **models.md** - Added validation philosophy, let it crash philosophy (bang methods), default values with lambdas, Rails 7.1+ patterns (normalizes, delegated types, store accessor), concern guidelines with touch chains
  - **frontend.md** - Added Turbo morphing best practices, Turbo frames patterns, 6 new Stimulus controllers (auto-submit, dialog, local-time, etc.), Stimulus best practices, view helpers, caching with personalization, broadcasting patterns
  - **architecture.md** - Added path-based multi-tenancy, database patterns (UUIDs, state as records, hard deletes, counter caches), background job patterns (transaction safety, error handling, batch processing), email patterns, security patterns (XSS, SSRF, CSP), Active Storage patterns
  - **gems.md** - Added expanded what-they-avoid section (service objects, form objects, decorators, CSS preprocessors, React/Vue), testing philosophy with Minitest/fixtures patterns

#### Credits

- Reference patterns derived from [Marc Köhlbrugge's Unofficial 37signals Coding Style Guide](https://github.com/marckohlbrugge/unofficial-37signals-coding-style-guide)

### [2.15.2] - 2025-12-21

#### Fixed

- **All skills** - Fixed spec compliance issues across 12 skills:
  - Reference files now use proper markdown links (`[file.md](./references/file.md)`) instead of backtick text
  - Descriptions now use third person ("This skill should be used when...") per skill-creator spec
  - Affected skills: agent-native-architecture, andrew-kane-gem-writer, compound-docs, create-agent-skills, dhh-rails-style, dspy-ruby, every-style-editor, file-todos, frontend-design, gemini-imagegen

#### Added

- **CLAUDE.md** - Added Skill Compliance Checklist with validation commands for ensuring new skills meet spec requirements

### [2.15.1] - 2025-12-18

#### Changed

- **`/workflows:review` command** - Section 7 now detects project type (Web, iOS, or Hybrid) and offers appropriate testing. Web projects get `/playwright-test`, iOS projects get `/xcode-test`, hybrid projects can run both.

### [2.15.0] - 2025-12-18

#### Added

- **`/xcode-test` command** - Build and test iOS apps on simulator using XcodeBuildMCP. Automatically detects Xcode project, builds app, launches simulator, and runs test suite. Includes retries for flaky tests.

- **`/playwright-test` command** - Run Playwright browser tests on pages affected by current PR or branch. Detects changed files, maps to affected routes, generates/runs targeted tests, and reports results with screenshots.
