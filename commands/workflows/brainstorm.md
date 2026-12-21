---
name: workflows:brainstorm
description: Explore requirements and approaches before planning, with Python/microservice context loaded for downstream sub-agents
argument-hint: "[feature idea or problem to explore] [--services svc-a,svc-b] [--non-interactive]"
---

# Brainstorm (Python)

This command is a thin wrapper that loads Python-specific context, runs the microservice focus gate, then delegates the brainstorming process to the `superpowers:brainstorming` skill.

## Feature Description

<feature_description> #$ARGUMENTS </feature_description>

If the feature description above is empty: in pipeline mode (`--non-interactive` in `$ARGUMENTS`), stop with the error `No feature description; pass one as the argument.` Otherwise ask the user: "What would you like to explore? Please describe the feature, problem, or improvement you're thinking about." Do not proceed without one.

## Prerequisites

If the `superpowers:brainstorming` skill is not available, halt and instruct the user:

> "This command requires the `superpowers` plugin, 7.1.0 or later. Install it with:
> `/plugin marketplace add obra/superpowers-marketplace`
> `/plugin install superpowers@superpowers-marketplace`"

## Step 1: Load Project Workflow Skills

Read `py-micro-superpowers.local.md` in the project root (or the legacy config file listed in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md`). If found, parse the YAML frontmatter for `workflow_skills.brainstorm`. If the key contains a non-empty list of skill names, resolve each through that file's "Applying this table" rules (renamed → new name with a note, removed or unknown → skipped with a warning) and load each remaining skill now. These provide project-specific Python/Django/domain context.

If no config exists or no `workflow_skills` key is present, proceed without additional skills.

## Step 2: Microservice Focus

Invoke the `microservice-focus` skill. It will:

- Receive `--services` and `--non-interactive` from `$ARGUMENTS` (forward both if present). `--services` skips the service prompt; `--non-interactive` puts the skill in pipeline mode, with no `AskUserQuestion`.
- Without `--services`, discover services (see the skill's discovery rules). Outside pipeline mode, prompt via `AskUserQuestion` if multiple services exist; in pipeline mode, use every discovered service without asking.
- Return the list of focused services + a `<focus_context>` block.

In single-service mode, the skill returns an empty service list and empty focus context. Skip Step 4.

## Step 3: Delegate to superpowers

Invoke the `superpowers:brainstorming` skill. Pass:

- The user's feature description from `<feature_description>` as the topic.
- A note that the user invoked brainstorming via `/workflows:brainstorm`, so they asked for it.
- The `<focus_context>` block returned from Step 2 (so the superpowers skill includes it in any sub-agent prompts it spawns).
- A note that any Python `workflow_skills` listed above are already loaded in the conversation as additional context.
- An instruction to include the `<focus_context>` block in the builder-check subagent prompt it dispatches.
- **An instruction to return control to this wrapper when it finishes a build outcome (quick task, one-file tool, change shown whole) or once the spec is approved, instead of invoking `superpowers:writing-plans`.** This wrapper owns the plan handoff so `/workflows:plan` can run the focus gate and the per-service split.
- **Pipeline mode** (`--non-interactive` in `$ARGUMENTS`; `--services` alone does not count): an instruction to take the feature description as the full intent, ask no questions (no `AskUserQuestion`, no clarifying or approval questions), make and record its own calls in the spec (as stated assumptions), and write and approve the spec without waiting for the user. When `<focus_context>` lists two or more services, the spec gets a `## Services` section naming only the services the change touches, one `- **<service>**: <role>` line per touched service (`<service>` is the service name or path from `<focus_context>`), so Step 4 and `/workflows:plan` do not spread the work to every discovered service.

The superpowers skill drives the rest of the conversation: it draws out intent, plays back what it heard, and sizes the work. Control then returns to this wrapper.

### Size outcome

`superpowers:brainstorming` (7.1+) ends in one of five outcomes:

| Outcome | What happens | This wrapper then |
|---------|--------------|-------------------|
| Quick task | Done at once | Light gate. Report what was done. |
| One-file tool | Built at once, with stated defaults | Light gate. Report what was built. |
| Change shown whole | Built after the user's yes | Light gate. Report what was changed. |
| Small change | Short spec at `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` | Step 4, then suggest `/workflows:plan`. |
| Project | Full spec plus builder check, same path | Step 4, then suggest `/workflows:plan`. |

### Light gate

The three build outcomes write code without `/workflows:work`'s quality gate, so check it here. Gate every service with changed files, focused or not: map each `git status --porcelain` path to its nearest ancestor directory below the repo root that holds a `pyproject.toml` (paths with none map to the repo root; the repo root in single-service mode). That directory, relative to the repo root, is `{path}`; for a focused service it equals the service's path in `<focus_context>`. Run each command inside it as `bash -c 'cd {path} && <runner> <cmd>'`, where `<runner>` (`uv run`, `poetry run` or nothing) comes from the runner detection rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md` ("Runner detection"): the nearest lockfile walking up from `{path}` decides, so uv workspace members use the workspace root's `uv.lock`. `<cmd>` is, in order:

1. `ruff check`
2. `ruff format --check`
3. `mypy .`, or the type checker the project configures
4. `pytest -q`

Before running a tool (`ruff`, `mypy` or the configured type checker, `pytest`) in a service, probe it: `bash -c 'cd {path} && <runner> <tool> --version'`. Skip the tool only if that probe fails. A skipped tool is not a failure: print one note line, e.g. `[service-a] mypy skipped: not installed`, and go on.

Report pass/fail per service with the failing output. Don't auto-fix, and don't ask (pipeline mode included); the user decides what to do next.

## Step 4: Multi-service spec post-processing (multi-service only)

`superpowers:brainstorming` always writes ONE spec to the default path: `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`. It does not know about per-service paths.

Run this step whenever brainstorming wrote a file under `docs/superpowers/specs/` (small change or project) **and** Step 2 returned a non-empty service list. After the superpowers skill returns, this wrapper post-processes the spec, without asking (pipeline mode included):

1. Read the spec at `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`.
2. Pick the target services. If the spec has a `## Services` section, the targets are only the services it names (by name or path); otherwise every focused service. Check each named service against the services found by the discovery rules in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md`. A named service that discovery did not find: in pipeline mode, stop with the error `Spec names service <name>, which service discovery did not find.`; otherwise print a one-line warning and leave it out.
3. For each target service, write a copy to `{service}/docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` (create the directory with `mkdir -p` first).
4. If the spec has no `## Services` section, prepend one to each per-service copy listing all focused services and their roles, so `/workflows:plan` can auto-detect scope on the next step (an existing section is kept as is). Example:

   ```markdown
   ## Services

   - **service-order**: Produces order events consumed by payment
   - **service-payment**: Handles payment processing triggered by orders
   - **lib-common**: Shared DTOs used by both services
   ```

5. Commit the split by path, so nothing else already staged goes in with it. Use `git rm` only if the root spec is in `HEAD`; otherwise drop it from the index if it was staged, delete the file, and leave it out of the commit pathspec:

   ```bash
   if git cat-file -e HEAD:<root spec> 2>/dev/null; then
     git rm -q -- <root spec>
     git add -- <per-service copies>
     git commit -m "docs: split spec per service" -- <root spec> <per-service copies>
   else
     git rm -q --cached --ignore-unmatch -- <root spec>
     rm -f -- <root spec>
     git add -- <per-service copies>
     git commit -m "docs: split spec per service" -- <per-service copies>
   fi
   ```

In single-service mode (Step 2 returned empty service list), this entire step is skipped — the root-level spec is the final artifact.

## Output

After the superpowers skill returns, summarize:

- The outcome brainstorming reached.
- For the build outcomes: the light gate result per service.
- For a small change or project: spec path(s) written, and the next step `/workflows:plan <spec-path>`.
- The focused services (if multi-service mode).
