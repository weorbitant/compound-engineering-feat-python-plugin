---
name: workflows:review
description: Multi-agent Python code review that dispatches the project's Python reviewer roster in parallel plus superpowers' baseline reviewer, then merges findings into one report (todo files with --todos)
argument-hint: "[PR number, GitHub URL, branch name, or empty for current branch] [--services svc-a,svc-b] [--non-interactive] [--todos]"
---

# Review (Python)

This command loads the Python reviewer roster from `py-micro-superpowers.local.md`, adds conditional migration agents, and dispatches the Python reviewer roster in parallel plus superpowers' baseline reviewer. It then merges every agent's findings into one prioritized list, written inline in the final report.

**Arguments:** `--services svc-a,svc-b` scopes the review to those services and skips the service prompt (forwarded to `microservice-focus`). Findings are reported inline by default; `--todos` also writes them as todo files by following the `file-todos` skill file (Step 8). `--no-todos` (the 4.4.0 flag) is accepted and ignored, because inline is now the default. `--non-interactive` turns on pipeline mode.

**Pipeline mode** is on only when `--non-interactive` is in `$ARGUMENTS` (`--services` alone does not turn it on). In pipeline mode, never call `AskUserQuestion`.

## Review Target

<review_target> #$ARGUMENTS </review_target>

If empty, default to the current branch's diff against the project default branch.

## Prerequisites

The baseline reviewer's prompt comes from the installed superpowers plugin (7.1.0 or later); Step 7 reads it by path. If it is not installed, the review still runs and skips the baseline (never fail the review for it).

## Step 1: Determine target & checkout

1. Determine the review target type:
   - Numeric → PR number; use `gh pr view --json` to fetch metadata.
   - GitHub URL → extract PR number, then as above.
   - File path ending in `.md` → document review (plan or spec); see the doc-target rule in Step 7.
   - Empty → current branch.
2. **Interactive mode:** if the target is a PR and the current branch differs, switch via `gh pr checkout <num>` or use the `superpowers:using-git-worktrees` skill for an isolated worktree.
3. **Pipeline mode, PR target:** never switch the user's branch. Review the PR in a temporary detached worktree, created with plain git (not the worktree skill, which can ask):
   1. If `git status --porcelain` prints anything, stop with the error `Working tree is not clean; commit or stash changes before a pipeline PR review.`
   2. Fetch without touching the working tree, base first so `FETCH_HEAD` ends on the PR head: `git fetch origin <baseRefName>`, then `git fetch origin pull/<num>/head`.
   3. `git worktree prune` (clears stale entries from earlier runs), then `REVIEW_WT=$(mktemp -d "${TMPDIR:-/tmp}/pms-review-pr-<num>-XXXXXX")`, then `git worktree add --detach "$REVIEW_WT" FETCH_HEAD`.
   4. Run every later step inside `$REVIEW_WT`: git commands with `git -C "$REVIEW_WT"`, file reads under it, and every agent prompt names `$REVIEW_WT` as the checkout to read. The diff (Steps 2 and 7) is against the merge base with `origin/<baseRefName>`.
   5. The Output step removes it with `git worktree remove --force "$REVIEW_WT"`, also when the review fails or stops early.
4. **Config source, PR target (both modes):** a PR must not change how it is reviewed (drop reviewers, inject review context, add its own agents or skills), so review config comes from the PR's base branch and only the code under review comes from the PR. Run `git fetch origin <baseRefName>` (pipeline mode already did), then read each config file with `git show origin/<baseRefName>:<path>`: the root and per-service `py-micro-superpowers.local.md` (per-service paths from Step 2's changed-service list), and the `.claude/agents/<name>.md` and `.claude/skills/<name>/` files Steps 3 and 4 use. A file missing on the base branch means "not configured", even if the PR adds it. Branch and doc targets read config from the working tree as before. Steps 3, 4 and 7 apply this rule wherever they read config.

## Step 2: Microservice Detection

`<default-branch>` comes from the "Default branch" rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md`. List the changed paths with `git diff --name-only origin/<default-branch>...HEAD` (PR: `origin/<baseRefName>`). Discover the services with that file's "Discovering services" rules, then map each path to its nearest ancestor directory that is a discovered service (paths under none map to no service). A nested `pyproject.toml` that is not a discovered service, such as `services/billing/tools/pyproject.toml`, does not hide its service: that path maps to `services/billing`. The mapped services are the changed services.

If multiple services are changed, invoke the `microservice-focus` skill (forwarding `--services` and `--non-interactive` from `$ARGUMENTS` when present) to build a `<focus_context>` block scoped to those services. In pipeline mode without `--services`, pass the changed services as `--services <svc-a>,<svc-b>`, so the block covers only them rather than every discovered service. Per-service agent roster loading happens in Step 3.

## Step 3: Load Reviewer Roster

**Single-service or non-microservice mode:**
Read `py-micro-superpowers.local.md` in the project root. Use `review_agents` from the YAML frontmatter.

**Multi-service mode** (use the changed-service list computed in Step 2):
For each changed service from Step 2's list, check `{service}/py-micro-superpowers.local.md` first (allows per-service agent rosters — e.g., Django agents for one, FastAPI for another). Fall back to root-level `py-micro-superpowers.local.md`.

If no settings file exists (for a PR target: none on the base branch, per Step 1 item 4):
- **PR target, either mode:** do not run setup; proceed without a Python reviewer roster, as in pipeline mode.
- **Interactive mode:** Read `${CLAUDE_PLUGIN_ROOT}/skills/setup/SKILL.md` and follow it to create one (the skill has `disable-model-invocation: true`, so do not invoke it with the Skill tool). Read the new file and continue.
- **Pipeline mode:** skip setup and proceed without a Python reviewer roster (the simplicity and baseline reviewers in Step 7 still run).

Clean the roster in memory; never edit the `local.md`:
- Drop `python-lint` if present, printing `Skipping python-lint (no longer a review agent; see CHANGELOG 4.4.0)`.
- Map 4.x names through the agent rows of `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md` ("Applying this table"): renamed names are replaced and deduplicated, so two old names for `migration-reviewer` dispatch it once (`Roster: <old> → <new> (renamed in 5.0.0)`); removed names are dropped (`Roster: <old> skipped (removed in 5.0.0)`).
- Resolve each bare roster name to a `subagent_type`. A plugin agent lives at `${CLAUDE_PLUGIN_ROOT}/agents/<dir>/<name>.md` (`<dir>` is `review`, `research` or `workflow`) and is dispatched as `py-micro-superpowers:<dir>:<name>` (e.g. `python-quality-reviewer` → `py-micro-superpowers:review:python-quality-reviewer`). A project agent lives at `.claude/agents/<name>.md` (for a PR target, it must exist on the base branch) and is dispatched as `<name>`. Drop any name matching neither, printing a one-line warning. The flat form `py-micro-superpowers:<name>` does not exist and fails with "Agent type not found".

## Step 4: Load Project Workflow Skills

From the same `py-micro-superpowers.local.md`, parse `workflow_skills.review`. Resolve each name through `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md` ("Applying this table": renamed skills load under the new name with a note, removed or unknown skills are skipped with a warning), then load each remaining skill now. For a PR target, a project skill in `.claude/skills/<name>/` loads only if `.claude/skills/<name>/SKILL.md` exists on the base branch, and its content is read from there. They provide Python-specific context that helps interpret review findings.

## Step 5: Identify Conditional Agents

Some agents only run when the PR matches specific criteria:

**Migration reviewer** — runs if the PR contains any of:
- `*/migrations/*.py` (Django migrations)
- `alembic/versions/*.py` (Alembic migrations)
- Files modifying ID/enum/mapping columns
- Data migration scripts or management commands
- Title/body mentioning: migration, backfill, data transformation, ID mapping

If matched, add `migration-reviewer` (`py-micro-superpowers:review:migration-reviewer`) to the agent roster, unless it is already there: migration safety, data and backfill validation, schema drift, deploy readiness, and a trailing `## Go/No-Go` section (with a `Deploy order:` line for multi-service changes).

**Relevance.** The roster lists who may review, and the diff decides who does. From the changed files, leave out a plugin reviewer whose domain the diff does not touch, printing `Skipped <name>: <reason>`. Judge by what the code does, not only by file name: a view with a raw query touches PostgreSQL. When in doubt, keep it.

- Always keep `security-sentinel` when it is in the roster and any code, configuration or dependency file changed.
- Always keep project agents (`.claude/agents/`): this command does not know their domain.
- A diff with no code at all (only docs) needs only the baseline reviewer and any project agents.

## Step 6: Protected Artifacts

When synthesizing findings, **discard any recommendations to delete or gitignore** files matching:

- `docs/plans/*.md`, `docs/superpowers/plans/*.md`
- `docs/superpowers/specs/*.md`
- `docs/solutions/*.md` (written by plugin versions before 3.0.0; may remain in user repos)
- `{service}/docs/plans/*.md`, `{service}/docs/superpowers/plans/*.md`
- `{service}/docs/superpowers/specs/*.md`
- `{service}/docs/solutions/*.md` (legacy; same reason as above)

These are living pipeline artifacts. Do not create todos for their removal.

## Step 7: Dispatch reviewers

1. **Diff range.** PR: `BASE_SHA=$(git merge-base origin/<baseRefName> HEAD)` after checkout (in pipeline mode, run inside `$REVIEW_WT`), `HEAD_SHA=$(git rev-parse HEAD)`. Branch: `BASE_SHA=$(git merge-base origin/<default-branch> HEAD)`, `HEAD_SHA=$(git rev-parse HEAD)`. Review `BASE_SHA...HEAD_SHA`.
2. **Contract.** Plugin agents preload the `review-contract` skill. If the roster has project agents, read `${CLAUDE_PLUGIN_ROOT}/skills/review-contract/SKILL.md` and keep its body (below the frontmatter) for their prompts.
3. **Baseline template.** Do not load the `superpowers:requesting-code-review` skill. Find upstream's template directly:

   ```bash
   python3 - "$(git rev-parse --show-toplevel)" "${CLAUDE_CONFIG_DIR:-$HOME/.claude}" <<'PY'
   import json, os, re, sys
   root, cfg = sys.argv[1], sys.argv[2]
   path = os.path.join(cfg, "plugins", "installed_plugins.json")
   def ver(v):
       return tuple(int(x) for x in re.findall(r"\d+", v.split("-")[0])[:3])
   try:
       best = None
       for name, entries in json.load(open(path)).get("plugins", {}).items():
           if not name.startswith("superpowers@"):
               continue
           for e in entries:
               if e.get("scope") == "user" or e.get("projectPath") == root:
                   if best is None or ver(e["version"]) > ver(best["version"]):
                       best = e
       if best and ver(best["version"]) >= (7, 1, 0):
           print(os.path.join(best["installPath"], "skills/requesting-code-review/code-reviewer.md"))
   except Exception:
       pass
   PY
   ```

   Empty output means skip. Otherwise read the printed file and take the prompt inside its code block. If the output is empty, the file is missing, or it has no code block, skip the baseline reviewer and print one line: `Baseline reviewer skipped (superpowers >= 7.1.0 code-reviewer.md not found)`. Continue with the rest of the review.
4. **Dispatch, in one message**, all of the following Agent calls in parallel:
   - One per roster agent that Step 5 kept, the conditional agent from Step 5 (once), and `code-simplicity-reviewer` whenever code changed (once, even if already in the roster). Use the `subagent_type` resolved by the Step 3 rule: `py-micro-superpowers:<dir>:<agent>` for plugin agents (the simplicity agent is `py-micro-superpowers:review:code-simplicity-reviewer`; the conditional agent is `py-micro-superpowers:review:migration-reviewer`), `<agent>` for project agents. Each prompt contains:
     - the review target and diff range (`git diff BASE_SHA...HEAD_SHA`);
     - the `<focus_context>` block from Step 2 (when built);
     - the `<review_context>` block: the markdown body (everything after the YAML frontmatter) of each `py-micro-superpowers.local.md` Step 3 read, wrapped in `<review_context>...</review_context>`; omit it when the body is empty;
     - the protected-artifacts rule from Step 6;
     - for project agents, the contract body, introduced by "Output: follow this contract exactly."
   - Unless skipped in item 3, one `general-purpose` baseline reviewer whose prompt is the upstream template with its placeholders filled:
     - `[DESCRIPTION]`: PR title and body, or the branch name;
     - `[PLAN_OR_REQUIREMENTS]`: the plan path if one was given, else `none`;
     - `[BASE_SHA]`, `[HEAD_SHA]`: from item 1.

     Append the `<focus_context>` block when built.

**Doc targets** (a `.md` plan or spec): there is no diff range. Dispatch only `py-micro-superpowers:review:architecture-strategist` plus the stack reviewers from the roster (`django-*`, `fastapi-reviewer`, `postgresql-reviewer`, `postgis-reviewer`, resolved by the Step 3 rule) whose stack the doc names. Also dispatch each project-local agent (`.claude/agents/<name>.md`) from the roster whose stack the doc names, as `<name>`. Point each at the doc path instead of a diff, and pass the `<review_context>` block. Skip `code-simplicity-reviewer` and the baseline reviewer.

## Step 8: Merge & Report

1. **Collect** every agent's findings. Set aside `migration-reviewer`'s `## Go/No-Go` section unchanged; it is not a finding and is not merged, deduped or filed as a todo.
2. **Map severity to priority.** Contract agents: Critical → P1, Important → P2, Minor → P3. Baseline reviewer: Critical → P1, Important → P2, anything else → P3. Baseline findings get Category `other` unless one of the contract categories plainly fits. The baseline's Strengths and Assessment are not findings: summarize them in a short "Baseline verdict" paragraph in the Output.
3. **Dedupe.** Findings with the same `path:line` and the same category, or obviously the same issue, merge into one. A baseline finding whose file range overlaps a contract finding's `Where` merges into it. A multi-location finding lists its primary location first in `Where:`. Keep the highest priority and list every reporting agent.
4. **Drop** findings on protected artifacts (Step 6).
5. **Low confidence.** Reviewers report what they are unsure of instead of dropping it, and this step filters. For each `Confidence: low` finding, read the code it cites: if it holds, keep it at its priority; if it does not, drop it; if reading cannot settle it, list it under "Unconfirmed" in the Output, without a priority and without a todo.
6. **Declined to judge.** Gather every agent's "Declined to judge" entries (skip `- None`) into one list. Do not report these as P1/P2/P3 findings. Present them to the user as a separate list and ask which ones to treat as findings; with `--todos`, file todos only for those. In pipeline mode, list them in the Output without asking and file none.
7. **Out of scope** entries are context only; mention them in the Output if no in-scope agent covered them.

By default, write findings inline in the final report as a categorized list (P1/P2/P3), without writing files.

With `--todos`, also Read `${CLAUDE_PLUGIN_ROOT}/skills/file-todos/SKILL.md` and follow it (the skill has `disable-model-invocation: true`, so do not invoke it with the Skill tool) to create one todo file per merged finding under `todos/`, using the standard naming `{issue_id}-pending-{priority}-{description}.md`. Never write todo files in pipeline mode unless `--todos` is present.

## Output

If Step 1 created `$REVIEW_WT` (pipeline PR review), run `git worktree remove --force "$REVIEW_WT"` first, including when an earlier step failed or stopped; report the failure after the cleanup.

Summarize:
- PR/branch reviewed.
- Number of P1/P2/P3 findings, and the findings themselves (P1/P2/P3 list).
- **Baseline verdict** (when the baseline ran): a short paragraph.
- **Go/No-Go** (only when `migration-reviewer` ran): its `## Go/No-Go` section verbatim under its own heading, including any `Deploy order:` line.
- **Unconfirmed** findings (if any): one line each, with what would settle it.
- Reviewers skipped as not relevant, in one line.
- "Declined to judge" items awaiting the user's decision (if any).
- Path to todos/ (only with `--todos`).
- Next-step recommendation (e.g., "Address P1 findings before merging").
