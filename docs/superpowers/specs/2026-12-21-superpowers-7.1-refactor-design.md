# py-micro-superpowers 4.4.0 + 5.0.0: superpowers 7.1 sync and refactor

**Date:** 2026-12-21 · **Status:** approved 2026-12-21 · **Base:** 4.3.1

## Intent

Make the plugin do what it claims on top of superpowers v7.1.0, and cut what doesn't belong in
a Python-microservices plugin. A deep review (four parallel passes, the key claims re-checked
by hand) found that the core workflows are partly broken today:

- `/workflows:review` never runs the Python reviewers. `superpowers:requesting-code-review`
  dispatches one generic reviewer and ignores the roster we hand it.
- `/workflows:work` can't execute multi-service plans. The executors take one plan with
  `### Task N` headings, and our root overview has none. Our test command
  `cd {service} && poetry run pytest` fails in `task-done`, which runs `"$@"` without a shell.
  "Force parallel" runs executors concurrently in one checkout, which upstream forbids.
- The SessionStart dependency check can't detect a missing superpowers, because any
  `docs/superpowers` dir matches its `find`.
- About a third of the content is frontend, media or Rails/TS leftovers from the fork origin,
  and the Python guidance is out of date.

## Goals

1. The four workflow commands work end to end on superpowers 7.1.0, single- and multi-service,
   verified on `examples/monorepo`.
2. `/workflows:review` actually runs the stack's Python reviewers, in parallel, with one output
   format that can be merged.
3. Nothing the plugin ships references a command, agent, skill, path or tool that doesn't exist,
   and `validate.sh` enforces that.
4. The plugin contains only what serves Python microservice work, and its Python guidance is
   current (Django 5/6, DRF, FastAPI, Pydantic v2, SQLAlchemy 2, pytest 8/9 and pytest-asyncio 1.x,
   PostgreSQL 15–18, Python 3.12–3.14, uv and poetry).

## Non-goals

- New features beyond the `review-contract` skill. This is a repair-and-prune release pair.
- A companion plugin for the removed frontend/media pieces.
- Changes to the services-pane mod beyond the task-ID regex.
- Doing the GitHub repo rename itself (the owner does it; we update references).

## Anti-goals

- Re-implementing in our wrappers what superpowers 7.1 now does: branch creation on `main`,
  plan header in task briefs, closing checks, deferred findings in the PR.
- A review that costs more without finding more. The roster stays stack-driven, and agents that
  don't apply to the diff don't run.
- 4.4.0 breaking anything for existing users: no removals, no renamed commands, and pipeline
  callers (`--services`) keep working.

## Constraints

- CLAUDE.md versioning rules: each release bumps `plugin.json`, `marketplace.json`, the README
  badge and current-version line, and adds a CHANGELOG entry. `./scripts/validate.sh` must pass.
- Minimum superpowers becomes **7.1.0**. The owner's local install and marketplace pin are still
  on 7.0.2, so `/plugin update superpowers` comes before any end-to-end testing.
- Every sub-agent dispatch we own carries `<focus_context>` (CLAUDE.md). The exception is
  superpowers' own implementer and reviewer subagents (see A4).

## Approaches

**Release shape** (picked by the owner): **4.4.0, then 5.0.0.** 4.4.0 fixes and syncs without
removing anything; 5.0.0 does the cut, merges, renames and content refresh. The alternative, one
big 5.0.0, was rejected: the diff is too large to review, and the workflow fixes would wait on the cut.

**Review orchestration** (picked by the owner): **the wrapper dispatches the roster itself.**
- Alternative: keep delegating to `requesting-code-review`. Rejected, because upstream has no roster input.
- Alternative: drop our agents and rely on upstream's reviewer. Rejected, because it loses all
  the Python-specific review.

**Shipping** (picked by the owner): **after our Python quality gate, hand off to
`superpowers:finishing-a-development-branch`.**
- Alternative: keep our own Step 5. Rejected: it loses 7.1's deferred-items-in-PR and the
  uncommitted-files safety rule, and we would keep re-porting them.

**Shared review output contract** (my call): a reference-only skill `review-contract`. Each
dispatch prompt in `review.md` includes its text verbatim, so it works whether or not agent
`skills:` preloading is used. Each agent's own "Output" section shrinks to "follow the review contract".

---

## Release 4.4.0 (MINOR): fix and sync

### A. Workflow commands on superpowers 7.1.0

**A1. `/workflows:brainstorm`**
- Replace the size table with upstream 7.1's five outcomes:

  | Outcome | What happens | What the wrapper does next |
  |---|---|---|
  | quick task | done | light gate |
  | one-file tool | built at once | light gate |
  | change shown whole | built after the user's yes | light gate |
  | small change | short spec, then the plan | spec split, `/workflows:plan` |
  | project | full spec plus builder check, then the plan | spec split, `/workflows:plan` |

- The per-service spec split (Step 4) runs whenever a spec file was written, not only for a project.
- On the three build paths, brainstorming writes code that skips our quality gate. After
  brainstorming returns, the wrapper runs a **light gate** on the touched services: ruff check,
  ruff format check, mypy (or the configured type checker), and pytest. It reports failures; it
  does not auto-fix. (My call: run the gate after the build rather than forbidding upstream from building.)
- Tell brainstorming the user asked for it, so its first reply stops at the question.
- Spec split commits by path: `git rm` the root spec, and commit the per-service copies with
  `git commit -- <paths>`.

**A2. `/workflows:plan`, per-service split (Step 4)**
- Each per-service plan header carries `**Goal:**` and `**Architecture:**`, plus a
  `## Global Constraints` section holding:
  - the service's full-suite test command, written to run as one argv (e.g.
    `bash -c 'cd orders && poetry run pytest'`; uv projects use `uv run pytest`);
  - the service's slice of focus context: path, stack, dependencies.
- 7.1 copies the plan header into every task brief, so this reaches every implementer and
  reviewer without any change to superpowers.

**A3. `/workflows:work`**
- **Multi-service:** the wrapper loops over the waves and runs the executor once per per-service
  plan, in dependency order. The root overview is never passed to an executor.
- **Force parallel:** removed.
- **Workspace and branch (my call):** set up once before the first wave, through
  `superpowers:using-git-worktrees`, so we use upstream's logic rather than our own. Then run the
  per-service install (`poetry install` or `uv sync`, chosen by lockfile) and each service's
  baseline tests. Every executor run starts on that feature branch, so its own guard against
  working on `main` never triggers. Tell each run which workspace and branch it is in. The
  single-service path does the same, minus the loop.
- **Final reviews:** record `HEAD` before each run and pass it as that run's base.
  7.1's `review-package PLAN_FILE MERGE_BASE HEAD` accepts any commit, so each service's final
  review covers only its own commits. Same-named per-service plans get separate workspaces
  (`sdd-workspace` records which plan owns each).
- **Checklist:** replace "all plan checkboxes ticked" with "every executor final message reports
  all tasks complete and no open Critical/Important findings".
- **Collect verbatim** each executor's "Deferred minors" and "Rulings I made" lists.
- **Step 4 (Python quality gate):** unchanged in scope (ruff, mypy, pytest, pre-commit per service).
- **Step 5 becomes:** invoke `superpowers:finishing-a-development-branch`, passing the collected
  deferred items and rulings, plus our extra PR body sections (Post-Deploy Monitoring & Validation).
  - In pipeline mode, answer its option question with "push and open a PR" up front.
  - `--no-ship` stops before the hand-off.
  - Drop the "Compound Engineered" badge.

**A4. `microservice-focus`**
- Stop pushing `<focus_context>` into SDD implementer and reviewer subagents. SDD forbids extra
  dispatch context, and the plan header now carries it (A2). Keep it for our own agents,
  brainstorming and writing-plans.
- Fix "pyproject.toml at the repo root"; the glob is `*/pyproject.toml`.
- Also detect `services/*/pyproject.toml` and uv workspaces (`[tool.uv.workspace].members`).
- Use one context-load rule: `{service}/CLAUDE.md` if present, else the first 50 lines of the
  README. Drop `prompt.md`.
- Pipeline mode: add an explicit `--non-interactive` flag (additive), replacing the undetectable
  "`disable-model-invocation` context" heuristic. `--services` still skips the focus gate, as today.

**A5. `/deepen-plan`**
- Research goes inside tasks as `####` headings, or into the spec. No `##`/`###` headings after
  the last task. The enhancement summary stays at 5 lines or fewer, or goes outside the header.
- Discovery paths use `${CLAUDE_CONFIG_DIR:-$HOME/.claude}`.
- Discovery is scoped to this plugin's agents and skills plus project `.claude/`, not every
  installed plugin.
- Remove the dead refs (`/technical_review`, `agents/docs/`, the React Query example) and fix the
  plan filename example.

### B. `/workflows:review` orchestration

**B1. Steps 7–8 rewritten:**
- The wrapper dispatches every roster agent, plus conditional migration agents, in parallel with
  the Agent tool. Each prompt carries the target diff range, `<focus_context>`, the protected-artifacts
  rule, and the review contract text.
- One baseline reviewer is dispatched from upstream `requesting-code-review/code-reviewer.md`, with
  its four placeholders filled.
- The wrapper merges the results:
  - dedupe by file:line plus issue;
  - map Critical/Important/Minor → P1/P2/P3;
  - drop protected-artifact findings;
  - keep "Declined to judge" as its own list.
- Doc targets (a plan or spec path) go to the roster's doc-capable agents only. The builder
  decides which; architecture-strategist at minimum.

**B2. New skill `review-contract`** (reference only, `user-invocable: false`). Review agents also list it
in `skills:`, which preloads it, so the contract holds when an agent is run outside `/workflows:review`. Per finding:
- severity (Critical / Important / Minor)
- `file:line`
- category
- issue
- fix
- confidence (high / medium)

After the findings come a "Declined to judge" list and an "Out of scope → owner agent" list. No
positive observations, no N/A rows, no PASS matrices.

**B3. Agents (no removals in 4.4.0)**
- Add `tools: Read, Grep, Glob, Bash` to every review and research agent.
- Add a `<focus_context>` preamble: "if present, review only the listed services; respect the
  declared dependencies".
- Replace each agent's bespoke output section with the contract.
- Remove `python-lint` from the `review_agents` defaults in `stack-detection.md`. It stays in
  `/workflows:work`'s gate.
- Remove `agent-native-reviewer` from always-on and from the "Comprehensive" depth.
- `code-simplicity-reviewer` stays always-on.
- **Existing rosters (my call):** users' `py-micro-superpowers.local.md` files keep old names.
  `review.md` skips `python-lint` and `agent-native-reviewer` with a one-line note, and doesn't
  rewrite the file.

### C. Dependency check (`scripts/check-dependencies.sh`)
- Read `installed_plugins.json` under `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/` and look
  for a `superpowers@*` key and its `version`. No directory `find`.
- `MIN_SUPERPOWERS=7.1.0`.
- Emit warnings the user sees. Per the Claude Code hooks docs, stderr from an exit-0 hook is
  never shown to Claude. Print a JSON `{"systemMessage": "..."}` on stdout and exit 0. The docs
  don't confirm that SessionStart renders `systemMessage` in the terminal, so verify it by hand.
  If it doesn't render, exit 2 with the warning on stderr: that doesn't block the session and
  shows the text to the user as a hook-failed notice.
- Warn only for REQUIRED items. Optional tools (agent-browser, rclone) are listed in the README,
  not warned about every session.

### D. `validate.sh` additions
These checks are new and fail the build:
1. The version matches across `plugin.json`, `marketplace.json`, the README badge, the README
   current-version line and the top CHANGELOG heading. The mod version matches between its
   manifest and `marketplace.json`.
2. Every `/command`, `agent-name` and `skill-name` referenced in commands, skills and agents exists.
   Plugin-prefixed `superpowers:` refs are checked against a static list of 7.1 skills.
3. Each SKILL.md is under 20,000 bytes, and each description is 1,024 characters or fewer.
4. Command frontmatter has `name` and `description`.
5. No hardcoded `~/.claude` outside a `${CLAUDE_CONFIG_DIR:-…}` expression.
6. `claude plugin validate .` runs on the root plugin when `claude` is installed, as it already
   does for mods.

### E. Smaller fixes in 4.4.0
- **`/reproduce-bug`:** correct agent names (`plugin:agent`), default port 8000, and invoke
  `superpowers:systematic-debugging`.
- **`/triage`:** `model: haiku` in frontmatter instead of prose; "next" skips instead of deleting
  the todo; fix the unbalanced code fence and the contradictory "don't wait for approval".
- **`disable-model-invocation: true`** on `deepen-plan`, `resolve_todo_parallel`, `test-browser`,
  `feature-video` and the `commit` skill.
- **`commit` skill:** handle a branch with no upstream (no bare `@{u}`).
- **Ask before pushing:** `resolve-pr-parallel` and `resolve_todo_parallel` ask before pushing;
  each resolver goes through `superpowers:receiving-code-review`.
- **README:** fix the context7 manual fallback (`.mcp.json` or `claude mcp add`, not `settings.json`).
- **services-pane:** the ledger regex accepts task IDs like `A1`, `6b` and `2.1`. Release as mod 0.1.2.
- **Outdated tool names:** replace `TodoWrite`, `MultiEdit` and "Task tool" with current tool names.
- **Version references:** README, `scripts/sandbox.sh` and `examples/monorepo/README.md` say 7.1.0.

### 4.4.0 verification
- `validate.sh` passes.
- With superpowers 7.1.0 installed, run on a `scripts/sandbox.sh` copy of `examples/monorepo`:
  1. `/workflows:brainstorm` on a small change → a spec split per service.
  2. `/workflows:plan` → per-service plans whose header carries the test command.
  3. `/workflows:work --method native` across two services in waves → one PR containing the
     Deferred items section.
  4. `/workflows:review` on that branch → more than one Python reviewer returns findings in
     contract format.
- Record the transcript notes in the PR.

---

## Release 5.0.0 (MAJOR): cut, merge, refresh

### F. Removals
- **Skills:** agent-browser, agent-native-architecture, frontend-design, gemini-imagegen, rclone, document-review.
- **Agents:** agent-native-reviewer, design-iterator, design-implementation-reviewer.
- **Commands:**
  - Frontend leftovers: feature-video, test-browser, agent-native-audit.
  - Covered elsewhere (`superpowers:writing-skills` or built-ins): heal-skill, create-agent-skill, generate_command.
  - Duplicates or no defined input: resolve_parallel.
  - Off-convention: changelog (a Discord template that conflicts with Keep a Changelog).
- **Also:** `review.md` Step 9 (browser offer), `work.md` screenshots section, the optional-tool
  bits of the dependency check, the best-practices-researcher skill map entries, and the
  superseded `docs/plans/2026-02-20-*`.
- The CHANGELOG gets an "Upgrading from 4.x" list naming each removal and what replaces it.
- **Old roster names (my call):**
  - `review.md` maps merged agents to their new owner (`data-integrity-guardian` and
    `deployment-verification-agent` → `migration-reviewer`).
  - It skips removed agents with a one-line warning.
  - `/setup` offers to rewrite the roster. It never rewrites silently.

### G. Merges and renames
- `data-integrity-guardian` and `deployment-verification-agent` → `migration-reviewer` (a Go/No-Go
  section plus multi-service deploy ordering). Constraint and transaction checks → `postgresql-reviewer`.
  PII → `security-sentinel`.
- `bug-reproduction-validator` → folded into `/reproduce-bug`, whose output is a failing pytest.
- `resolve_todo_parallel` → `resolve-todos`.
- `django-async` → `celery-channels`, framework-agnostic.
- `fastapi-sqlalchemy` → `sqlalchemy-patterns`.
- Ownership, so findings don't duplicate:

  | Topic | Owner | Removed from |
  |---|---|---|
  | Migrations | migration-reviewer | postgresql-reviewer §4, fastapi-reviewer §17 |
  | N+1 and indexes | postgresql-reviewer | performance-oracle, drf-reviewer, fastapi-reviewer (one-line pointers remain) |
  | Secrets and settings | security-sentinel | — |
  | Mechanical style | ruff | python-quality-reviewer, which keeps semantic typing and Pydantic |

- `/workflows:review` writes findings inline by default; `--todos` opts into `file-todos`.

### H. Content refresh
Fix the concrete errors found in review. Examples:
- **Django:** `CheckConstraint(condition=)`; `on_commit` before enqueueing Celery tasks; the
  idempotency example becomes a conditional UPDATE.
- **FastAPI:** `Annotated[..., Depends()]`; `lifespan`; pure ASGI middleware; 404 rather than 200 `null`.
- **Python typing:** PEP 695 taught first; a Pydantic warning on `from __future__ import annotations`.
- **Postgres:**
  - `SET NOT NULL` via `CHECK NOT VALID` → `VALIDATE`;
  - `lock_timeout`;
  - equality-then-range index ordering;
  - PG 15–18 features;
  - `uuidv7()` / Python 3.14 `uuid.uuid7`.
- **pytest-asyncio 1.x** (Django and pytest skills): `asyncio_default_fixture_loop_scope`, no
  `event_loop` fixture; anyio for FastAPI.
- **Security:** Python checks (pickle, `yaml.load`, `shell=True`, `eval`, `mark_safe`, SSRF, JWT
  alg, ruff `S`, pip-audit) replace the JS greps; cite OWASP 2025.
- **Package manager:** uv supported throughout, chosen by lockfile.
- **Company conventions:** one copy, in `python-style`. Line length comes from the ruff config.
- **Agent size:** `python-quality-reviewer`, `migration-reviewer` and `fastapi-reviewer` drop to
  about 200 lines or fewer, with examples moved into skill references.
- **Research agents:** remove the hardcoded "current year".
- **`repo-research-analyst`:** maps services, shared libs, compose and CI instead of GitHub issue labels.

### I. Conventions and housekeeping
- **Skill descriptions:** "Use when…" triggering conditions only, per upstream writing-skills.
  Update the CLAUDE.md checklist and fix its skills tree.
- **`model:` in skills:** the docs confirm it only applies when the user types `/name`, or to a
  `context: fork` skill. It has no effect when Claude invokes a skill, and typing `/django-patterns`
  switches that turn to the skill's model. Remove it from all knowledge skills. Add
  `user-invocable: false` to knowledge skills users never type (django-*, fastapi-*, sqlalchemy-*,
  pytest-, postgres*, postgis-, python-*, microservice-focus, review-contract).
- **`validate.sh`:** add a leftover guard (`*.js` greps, typescript, swift, rails, compound-engineering)
  with a small allowlist for CHANGELOG history.
- **CHANGELOG:** pre-fork history goes under an "Upstream (pre-fork)" heading.
- **`.gitignore`:** add `.superpowers/`, `.claude/settings.local.json`, `node_modules/`, `tmp/`.
- **Counts:** expected about 19 agents, 9 commands and 16 skills. `validate.sh` is the source of
  truth; README tables and `plugin.json` must match.

### 5.0.0 verification
- `validate.sh`, including the new guards, passes.
- The 4.4.0 sandbox walkthrough passes again.
- `grep` finds no reference to any removed name outside the CHANGELOG.

## Release process (my call)
Two branches and two PRs. `refactor/4.4.0` ships and is released, with its own sandbox walkthrough
recorded in its PR. Then `refactor/5.0.0` branches from the released 4.4.0.

## Left to the builder
- Task breakdown and ordering within each release.
- Exact wording of agent checklists and skill content, within the facts above.
- Whether light-gate and quality-gate logic share a helper.
- The verification items flagged above:
  - which agents handle doc targets.

## Decided by the owner
- **Repo rename: yes.** The owner renames the GitHub repo to `weorbitant/py-micro-superpowers`
  (GitHub redirects the old URL). 4.4.0 updates every URL reference (`plugin.json`, README,
  `/report-bug`, `work.md`), and `validate.sh`'s leftover check allows the old name in CHANGELOG
  history only.
