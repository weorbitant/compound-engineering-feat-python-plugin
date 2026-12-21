---
name: workflows:plan
description: Transform a spec into a Python-flavored implementation plan, delegating plan-writing to superpowers
argument-hint: "[spec path, feature description, or bug report] [--services svc-a,svc-b] [--non-interactive]"
---

# Plan (Python)

This command is a thin wrapper that loads Python-specific context, runs the microservice focus gate, then delegates plan writing to the `superpowers:writing-plans` skill.

## Input

<input> #$ARGUMENTS </input>

If the input is empty: in pipeline mode (`--non-interactive` in `$ARGUMENTS`), stop with the error `No spec path or feature description; pass one as the argument.` Otherwise ask the user: "What would you like to plan? Provide a spec path (typically under `docs/superpowers/specs/`) or a feature description." Do not proceed without one.

## Prerequisites

If the `superpowers:writing-plans` skill is not available, halt and instruct the user:

> "This command requires the `superpowers` plugin, 7.1.0 or later. Install it with:
> `/plugin marketplace add obra/superpowers-marketplace`
> `/plugin install superpowers@superpowers-marketplace`"

## Step 1: Load Project Workflow Skills

Read `py-micro-superpowers.local.md` in the project root (or the legacy config file listed in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md`). If `workflow_skills.plan` is set, resolve each name through that file's "Applying this table" rules (renamed → new name with a note, removed or unknown → skipped with a warning) and load each remaining skill now. They inform the plan with Python/Django/domain-specific patterns.

## Step 2: Microservice Focus

**Spec scope (first).** If the input is a spec path whose spec has a `## Services` section (brainstorm may have set the scope), check each service it names (by name or path) against the services found by the discovery rules in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md`. A named service that discovery did not find: in pipeline mode, stop with the error `Spec names service <name>, which service discovery did not find.`; otherwise print a one-line warning and leave it out. Then:

- **Pipeline mode without `--services`:** forward the spec's services to the skill as `--services`. The focused list is exactly those services; nothing else from discovery is merged in, and Step 4 splits only into them.
- **Otherwise** (`--services` given, or interactive): after the skill returns, merge the spec's services into the focused list.

Without a `## Services` section, the focused list is what the skill returns.

Invoke the `microservice-focus` skill. It will:

- Receive `--services` and `--non-interactive` from `$ARGUMENTS` (forward both if present). `--services` skips the service prompt; `--non-interactive` puts the skill in pipeline mode, with no `AskUserQuestion`.
- Without `--services`, discover services (see the skill's discovery rules). Outside pipeline mode, prompt via `AskUserQuestion` if multiple services exist; in pipeline mode, use every discovered service without asking (unless the spec scope rule above forwarded the spec's services).
- Return the list of focused services + a `<focus_context>` block.

In single-service mode, the skill returns an empty service list and empty focus context. Skip Step 4.

## Step 3: Delegate to superpowers

Invoke the `superpowers:writing-plans` skill. Pass:

- The input (spec path or feature description) as the planning topic.
- The `<focus_context>` block from Step 2.
- A note that loaded Python `workflow_skills` are available in conversation.
- **An instruction to stop after the user has reviewed the saved plan and chosen an execution method (Subagent-driven or Native), and NOT to invoke `superpowers:subagent-driven-development` or `superpowers:executing-plans`.** Execution goes through `/workflows:work`, which owns the Python quality gate. Record the chosen method for the Output step.
- **Pipeline mode** (`--non-interactive` in `$ARGUMENTS`; `--services` alone does not count)**:** skip the plan-review prompt and the method question; record Subagent-driven.

The superpowers skill drives plan writing: the `**Spec:**` pointer, `## Global Constraints`, `## Review Focus`, task decomposition with `**Interfaces:**` blocks, and self-review. It saves the plan to `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`. Control then returns to this wrapper for Step 4.

## Step 4: Multi-service plan post-processing (multi-service only)

`superpowers:writing-plans` always writes ONE plan to the default root path. It does not know about per-service paths or the `services:` YAML frontmatter convention.

If Step 2 returned a non-empty service list, **after the superpowers skill returns**, this wrapper post-processes the plan:

1. Read the plan at `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`.
2. Add or update the YAML frontmatter to include `status: active` and a `services:` section so `/workflows:work` can execute in dependency order:

   ```yaml
   status: active
   services:
     service-a:
       depends_on: []
     service-b:
       depends_on:
         - service: service-a
           reason: "<inferred from focus context or asked>"
   ```

   Determine dependencies from the `<focus_context>` block's `dependencies:` section. Ask the user to confirm or adjust the graph before writing the final plan (pipeline mode: don't ask; use the inferred graph).

3. **Per-service plan files** — for each focused service, write a copy of the plan to `{service}/docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md` (create the directory with `mkdir -p` first). Each per-service plan gets YAML frontmatter containing only `status: active`. Do not copy the `services:` section into per-service plans: a per-service run must not pick up the whole dependency graph. Each per-service plan contains the tasks scoped to that service, the acceptance criteria, and the file changes for that service only. Task implementers only ever see their own plan file, so carry the shared header into every per-service plan:
   - **`**Spec:**` pointer** — rewrite it to that service's spec copy (`{service}/docs/superpowers/specs/...`) when one exists; otherwise keep the original path.
   - **`**Goal:**` and `**Architecture:**`** — copy from the root plan.
   - **`## Global Constraints`** — copy verbatim, then add two lines for this service:
     - `- Test command (whole suite, run from repo root): bash -c 'cd {path} && <runner> pytest'`, where `{path}` is the service's directory from the `<focus_context>` block (e.g. `services/billing`) and `<runner>` (`uv run`, `poetry run`, or nothing for bare `pytest`) comes from the runner detection rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md` ("Runner detection"): the nearest lockfile walking up from `{path}` decides, so uv workspace members use the workspace root's `uv.lock`.
     - `- Service: {service} ({path}); stack: {stack}; depends on: {deps or none}`, taken from the `<focus_context>` block.

     superpowers copies everything above the first `### Task` heading into each task brief, so every implementer and reviewer gets these lines. The test command is one argv (executors run it without a shell), hence `bash -c`.
   - **`**Interfaces:**` blocks** — keep each task's block verbatim, so cross-service signatures are not lost in the split.
   - **`## Review Focus`** — give each item to the service whose code it exercises, together with the test that pins it. Items that span services stay in the root overview.

4. **Root overview** — keep the root-level plan at `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`. **Rewrite** its body to contain only: the dependency graph, execution order, links to the per-service plans (from sub-step 3), cross-cutting concerns, and cross-service Review Focus items. The detailed per-service tasks now live in the per-service files — they should NOT be duplicated in the root.

In single-service mode (Step 2 returned empty service list), this entire step is skipped — the root plan is the final artifact. It still gets `status: active`: if the plan has no YAML frontmatter, add one at the top containing `status: active`; if it has frontmatter without `status:`, add the key. `/workflows:work` picks plans by this status and sets it to `completed` when it ships.

## Step 5: Commit the plan

`/workflows:work` runs in a worktree created from `HEAD`, so an uncommitted plan is not there. Commit the plan file(s) by path, so nothing else already staged goes in with them (hooks stay on; never `--no-verify`):

```bash
git add -- <paths>
git commit -m "docs: plan <feature-name>" -- <paths>
```

`<paths>` is the plan file in single-service mode, or the root overview plus every per-service plan in multi-service mode. Skip the commit if those paths have no changes (`git status --porcelain -- <paths>` is empty). Do this in pipeline mode too, without asking.

## Output

Confirm: "Plan written to `<path>`" (and per-service locations if applicable). Suggest the next step with the method the user chose: `/workflows:work <plan-path> --method subagent` or `--method native`.
