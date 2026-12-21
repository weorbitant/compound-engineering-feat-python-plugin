---
name: workflows:work
description: Execute a plan via superpowers, gated by a Python-specific quality bar (pytest + ruff + mypy + pre-commit), with multi-service execution ordering preserved
argument-hint: "[plan file path] [--method subagent|native] [--services svc-a,svc-b] [--no-ship] [--non-interactive]"
---

# Work (Python)

This command is a wrapper around the two superpowers executors, `superpowers:subagent-driven-development` (Subagent-driven) and `superpowers:executing-plans` (Native). It loads Python-specific context, runs the microservice focus gate, optionally honors per-service execution ordering, delegates plan execution, then enforces a Python quality gate before any PR is created.

## Input Document

<input_document> #$ARGUMENTS </input_document>

If empty, outside pipeline mode, ask the user for a plan path (typically under `docs/superpowers/plans/` or `{service}/docs/superpowers/plans/`). Do not proceed without one.

**Pipeline mode** (`--non-interactive` in `$ARGUMENTS`) never asks. With no plan path, it picks the newest plan in `docs/superpowers/plans/*.md` whose frontmatter has `status: active` (newest by the `YYYY-MM-DD-` filename prefix; on a tie, the latest commit time from `git log -1 --format=%ct -- <path>`, then the file mtime for an uncommitted plan, then the path that sorts last) and prints `Using plan: <path>`. If there is none, it stops with the error `No active plan under docs/superpowers/plans/; pass a plan path as the argument.`

## Prerequisites

If the `superpowers:subagent-driven-development` or `superpowers:executing-plans` skill is not available, halt and instruct the user:

> "This command requires the `superpowers` plugin, 7.1.0 or later. Install it with:
> `/plugin marketplace add obra/superpowers-marketplace`
> `/plugin install superpowers@superpowers-marketplace`"

## Step 1: Load Project Workflow Skills

Read `py-micro-superpowers.local.md` (or the legacy config file listed in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md`). If `workflow_skills.work` is set, resolve each name through that file's "Applying this table" rules (renamed → new name with a note, removed or unknown → skipped with a warning) and load each remaining skill now (e.g., `django-patterns`, `pytest-patterns`).

## Step 2: Microservice Focus + Execution Order

**Ship-only check (first):** if the input plan is a root plan (its frontmatter has `services:`) and every listed `{service}/docs/superpowers/plans/<same filename>` has `status: completed`, there is nothing left to execute. Skip the rest of Step 2 and Step 3 (ship-only run) and go to Step 4. On this path the focused services are the root plan's `services:` keys: build the `<focus_context>` block from them and their `depends_on`, and use it for Step 4. No worktree is created this run, so in pipeline mode the base branch for Step 5 is the repo's default branch, from the "Default branch" rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md`.

Invoke the `microservice-focus` skill. It will:

- Receive `--services` and `--non-interactive` from `$ARGUMENTS` (forward both if present). `--services` skips the service prompt; `--non-interactive` puts the skill in pipeline mode, with no `AskUserQuestion`.
- Without `--services`, discover services (see the skill's discovery rules). Outside pipeline mode, prompt via `AskUserQuestion` if multiple services exist; in pipeline mode, use every discovered service without asking.
- Return the list of focused services + a `<focus_context>` block.

**Pipeline mode** (`--non-interactive` in `$ARGUMENTS`): no step of this command calls `AskUserQuestion`. Where a step below would ask, it takes the stated default or stops and reports. `--services` alone only skips the service prompt; every other question is still asked.

**If the plan's YAML frontmatter contains a `services:` section:**

1. Treat those as the focused services (override the prompt result).
2. Parse the dependency graph from the frontmatter.
3. Build a topological execution order (wavefront pattern):
   - Wave 1: services with `depends_on: []`
   - Wave 2: services depending only on Wave 1
   - etc.
4. Detect cycles: if found, report to user and treat services in the cycle as independent.
5. Show the execution plan and get user confirmation (pipeline mode: skip and use the default order):

```
Execution plan:
  Wave 1 (no deps):
    service-a — Order management (Django 5.0, Celery)
    lib-common — Shared DTOs and schemas
  Wave 2 (after wave 1):
    service-b — Payment processing (FastAPI, SQLAlchemy) — depends on service-a

Services run one at a time in this order, in one workspace.
Options: [Confirm] [Adjust order]
```

Each service's run uses its per-service plan, `{service}/docs/superpowers/plans/<root plan filename>`. The root plan is an overview with no `### Task` headings; never hand it to an executor.

**If the plan has no `services:` frontmatter** (single-service mode, or `--services` with a per-service plan as input), skip the wavefront/cycle logic above. Step 3 does one run on the input plan.

## Step 3: Delegate plan execution to superpowers

Pick the execution method, first match wins:

1. `--method subagent` or `--method native` in `$ARGUMENTS`.
2. The method the user chose when `/workflows:plan` finished (if it is in this conversation).
3. Otherwise ask via `AskUserQuestion`. In pipeline mode, use Subagent-driven without asking.

| Method | Skill | Tradeoff |
|--------|-------|----------|
| Subagent-driven | `superpowers:subagent-driven-development` | Fresh implementer and reviewer per task, then a whole-branch review. Most thorough; costs a fresh context per task and per review. |
| Native | `superpowers:executing-plans` | This session implements every task, then one fresh reviewer checks the whole branch. Cheapest and fastest; no independent review until the end. |

1. **Workspace.** Invoke `superpowers:using-git-worktrees` once, to create or confirm the worktree and feature branch (pipeline mode: the run itself is consent to a worktree; do not ask). Tell it to skip its project setup and baseline tests: this wrapper runs them per service, and a root-level `pytest` mixes service environments. Then, in each focused service (or the repo root in single-service mode), install by the runner detection rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md` ("Runner detection") (`uv` → `uv sync`; `poetry` → `poetry install`; none → `pip install -e .`) and run the baseline `pytest` with the matching runner. If a baseline fails, stop and ask whether to proceed or investigate; in pipeline mode, stop and report the failures.

   **Plan check.** The worktree is created from `HEAD`, so only committed plans are in it. Confirm the input plan (and, multi-service, every per-service plan from Step 2) exists at the same path inside the worktree. If any is missing, stop and report the missing paths, telling the user to commit the plan (`/workflows:plan` commits it) and re-run.

2. **Runs.** Multi-service: run the waves in order, and the per-service plans within a wave one at a time (executors share one checkout; never run two at once). No `services:` frontmatter: one run on the input plan. Before each run, record `START=$(git rev-parse HEAD)`, then invoke the chosen executor with:
   - that per-service plan path (or the input plan);
   - "You are already in workspace `<path>` on branch `<branch>`; don't create another, and skip project setup and baseline tests (already done per service)";
   - "Use `<START>` as MERGE_BASE for the final review";
   - "Don't invoke finishing-a-development-branch". This wrapper owns finishing (Steps 4 and 5).

   The plan header carries `**Goal:**`, `**Architecture:**`, the service line and the test command, and the executor copies it into every task brief, so don't pass the test command or the `<focus_context>` block separately (superpowers' executors forbid extra dispatch context; the plan header carries the service slice). Each executor keeps a per-plan workspace at `.superpowers/sdd/<plan-basename>/` (ledger, briefs, test log); leave it alone, as it is how an interrupted run resumes.

3. **Collect.** From each run's final message, copy "Deferred minors", "Rulings I made" and any parked findings verbatim, labelled by service (`[service-a] ...`). Step 5 hands them to finishing.

## Step 4: Python Quality Gate (MANDATORY — blocks Step 5)

Step 5 cannot start until all checks in this step pass. This is not advisory.

1. **Full Test-and-Fix Cycle** — loop until clean:

   ```
   LOOP:
     a. Run full test suite: each focused service's test command from its plan header, in
        sequence (multi-service), or the input plan header's test command (single-service).
        If the plan header has no test-command line (single-service plans usually don't),
        run `<runner> pytest` at the repo root, with `<runner>` from the runner detection
        rule in microservice-focus's service-discovery.md (at the repo root: `uv run` if
        `uv.lock` exists, `poetry run` if `poetry.lock` exists or `pyproject.toml` has
        `[tool.poetry]`, nothing otherwise).
        → If tests fail: read failures, fix the code, re-run from (a). Do NOT proceed.
     b. Run linting via the `py-micro-superpowers:workflow:python-lint` agent (ruff + mypy),
        once per focused service (single-service: once, at the repo root). Its prompt
        names the service path `{path}` and carries the `<focus_context>` block when built.
        → If linting fails: fix issues, re-run from (a) — lint fixes can break tests.
     c. Run pre-commit hooks on all staged files (`pre-commit run --all-files` or
        `git stash && git stash pop` to trigger the install).
        → If hooks fail: fix issues, re-run from (a).
   ```

   Do not skip this cycle. Every fix can introduce new failures — always re-run from the top.

2. **Optional Reviewer Agents** — for risky or large changes, read `review_agents` from `py-micro-superpowers.local.md`. If present, clean and resolve the roster with the same rules as `/workflows:review` Step 3 (skip `python-lint` with a note, map 4.x names through the agent rows of `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md` and deduplicate, resolve plugin agents to `py-micro-superpowers:<dir>:<name>` from `${CLAUDE_PLUGIN_ROOT}/agents/<dir>/<name>.md` and project `.claude/agents/<name>.md` agents to `<name>`, warn on and drop unknown names), then dispatch each with the Agent tool using that `subagent_type`, in parallel in one message, with the `<focus_context>` block when built and the `<review_context>` block built as in `/workflows:review` Step 7 (the config file's markdown body). Present findings; address critical ones before proceeding.

3. **Final Validation Checklist** — all must be true:
   - [ ] Every executor final message reports all tasks complete and no open Critical/Important findings (only when Step 3 ran executors; on the ship-only path no executor ran, so this item does not apply)
   - [ ] Full test suite passes (not just the tests added)
   - [ ] Linting passes with zero warnings
   - [ ] Pre-commit hooks pass on all changed files
   - [ ] Code follows existing patterns

   If any check fails: fix and re-run the full cycle. Do not proceed to Step 5.

4. **Operational Validation Plan** — REQUIRED before PR:

   Write a `## Post-Deploy Monitoring & Validation` section for the PR description of every change (Step 5 passes it to finishing). Include:
   - Log queries/search terms
   - Metrics or dashboards to watch
   - Expected healthy signals
   - Failure signals + rollback/mitigation trigger
   - Validation window + owner

   If truly no production/runtime impact: include the section with `No additional operational monitoring required: <reason>`.

5. **Mark per-service plans done** — once the checks above pass, set `status: completed` (from `active`) in the frontmatter of every per-service plan whose tasks this run completed. This happens before the `--no-ship` stop, so it applies to normal and `--no-ship` runs.

6. **Commit the gate's changes** — if Steps 4.1–4.5 changed any files (test/lint/pre-commit fixes, plan status), commit them by path: `git add <paths>` then `git commit -m "<conventional message>" -- <paths>`. Hooks stay on; never `--no-verify`. Finishing pushes only committed work.

7. **`--no-ship` boundary** — If `--no-ship` was passed, stop here and report; do not run Step 5.

## Step 5: Finish

Prerequisite: Step 4 quality gate passed. If not, return to Step 4. Never skip pre-commit hooks with `--no-verify`.

1. **Invoke `superpowers:finishing-a-development-branch`**, passing:
   - the deferred items and rulings collected in Step 3, for its "Deferred items" PR section;
   - the PR body content below (Summary, Testing, and the Post-Deploy Monitoring & Validation section from Step 4.4), to put in the PR description;
   - "Step 4 already ran the full suite per service; for your test step use these commands, not a root `pytest`:" followed by each focused service's test command from its plan header (single-service: the plan header's test command, or the repo-root `<runner> pytest` fallback from Step 4.1);
   - in pipeline mode: "choose: push and create a PR; do not ask", plus the base branch: the one the worktree was created from, or on the ship-only path the default branch from Step 2.

   ```markdown
   ## Summary
   - What was built
   - Why it was needed
   - Key decisions made

   ## Testing
   - Tests added/modified
   - Manual testing performed

   ## Post-Deploy Monitoring & Validation
   - **What to monitor/search**
     - Logs:
     - Metrics/Dashboards:
   - **Validation checks (queries/commands)**
     - `command or query here`
   - **Expected healthy behavior**
     - Expected signal(s)
   - **Failure signal(s) / rollback trigger**
     - Trigger + immediate action
   - **Validation window & owner**
     - Window:
     - Owner:
   - **If no operational impact**
     - `No additional operational monitoring required: <reason>`
   ```

2. **Mark the input plan done** — only after finishing reports success (merged locally, or pushed with a PR created). In the checkout finishing leaves you in, set `status: completed` (from `active`) in the input plan's YAML frontmatter (`/workflows:plan` writes `status: active` in both modes; if an older plan has no `status:`, add it) and commit it by path (`git commit -m "docs: mark plan <name> completed" -- <input plan>`; hooks stay on). If a PR was created, `git push` so the PR carries the commit. If finishing kept the branch, discarded it, or failed, leave the input plan `active`. `--no-ship` runs never reach this step, so they never mark it.

3. **Notify user** — summarize what shipped, link to the PR (if one was created), list the deferred items, and note any follow-ups.
