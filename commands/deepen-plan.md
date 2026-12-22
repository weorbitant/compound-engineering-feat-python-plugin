---
name: deepen-plan
description: Research the open questions in an implementation plan and add what changes the implementation to the tasks it affects
argument-hint: "[path to plan file]"
disable-model-invocation: true
---

# Deepen Plan

Take a plan from `/workflows:plan` and settle what it leaves uncertain: library behavior it assumes, edge cases it skips, risks in its design. The result is the same plan, with research added to the tasks it changes. This command writes no application code.

A good result lets the implementer avoid a mistake or a lookup. Research that only confirms what a task already says does not go in.

## Plan File

<plan_path> #$ARGUMENTS </plan_path>

If the path is empty, list recent plans (`ls -t docs/superpowers/plans/ docs/plans/ 2>/dev/null`; the second path is for plans created before v3.0.0) and ask which one to deepen.

**Multi-service plans.** If the plan has `services:` frontmatter it is a root overview with no tasks: deepen the per-service plans it links to (`{service}/docs/superpowers/plans/<same filename>`). Invoke the `microservice-focus` skill to build a `<focus_context>` block, and include it in the prompt of every sub-agent.

## 1. Find what needs research

Read the plan and the spec on its `**Spec:**` line. For each task, note the questions whose answer would change how it is built. Typical ones:

- behavior of a library or API at the version this project has installed
- a pattern the codebase already has that the task should follow
- failure modes, concurrency, data volume or security the task does not address
- a migration, contract change or deploy order with consequences outside the task

Tasks with no open question need no research. If none has any, say so and stop.

## 2. Load the relevant skills

Load the skills that match the plan's stack into this session: this plugin's (`${CLAUDE_PLUGIN_ROOT}/skills/`), the project's (`.claude/skills/`), and those in `workflow_skills.plan` of `py-micro-superpowers.local.md`, resolved through the "Applying this table" rules in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md`. Many questions end here.

## 3. Answer the questions

Answer directly what takes a few lookups: read the code, or query context7 (`resolve-library-id`, then `query-docs`) or the web.

Delegate when a question needs wide reading that would fill this session, or when several sizeable questions are independent. Group related questions into one agent, and dispatch agents that can run together in one message:

| Need | `subagent_type` |
|------|-----------------|
| Library docs, versions, outside practice | `py-micro-superpowers:research:best-practices-researcher` |
| How this repository does something | `py-micro-superpowers:research:repo-research-analyst` |
| Why existing code is the way it is | `py-micro-superpowers:research:git-history-analyzer` |

Give each agent the plan path, the tasks concerned and the specific questions.

**Design review.** When the plan carries a risk that is expensive to find after implementation, send it to the reviewer that owns that risk: `py-micro-superpowers:review:migration-reviewer` for schema or data changes, `py-micro-superpowers:review:security-sentinel` for auth, payments or personal data, `py-micro-superpowers:review:architecture-strategist` for new services or changed contracts. Project agents in `.claude/agents/<name>.md` are dispatched as `<name>`. The other reviewers judge code, so leave them to `/workflows:review`.

## 4. Update the plan

Superpowers' `task-brief` copies everything above the first `### Task` into every task's brief, and ends a task's brief at the next heading of equal or shallower depth. So where text goes decides who reads it:

- Put research inside the task it informs, as a `#### Research insights` subsection at the end of that `### Task N` section. Plan-wide research goes in the spec file.
- Add no `##` or `###` heading after the last `### Task`: executors would run it as a plan-level closing check.
- Above the first task, add only the `**Deepened:**` summary below. Every task pays for text placed there.
- Keep the existing steps. When research shows a step is wrong, correct the step and say so in the summary.
- When sources conflict or a finding calls for a design decision, leave the plan as it is on that point and raise it with the user.

Write each insight as a recommendation with its reason, a short snippet where the exact code matters, and a link for claims about library behavior.

Example:

```markdown
**Spec:** docs/superpowers/specs/2026-05-25-orders-api-design.md

**Deepened:**
- 2026-05-26; tasks changed: 2
- Task 2: duplicate submissions need an idempotency key

---

### Task 2: Add POST /orders endpoint

- [ ] **Step 1: Write the endpoint with FastAPI and a Pydantic request model**

#### Research insights

- Require an `Idempotency-Key` header and return the stored response on a repeat: the client retries on timeout, so duplicates will happen.
- Declare the session dependency with `scope="function"`, so a failed commit is not reported as 201: https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/
```

## 5. Commit

`/workflows:work` runs in a worktree created from `HEAD`, so uncommitted research never reaches the executor. Commit the changed files by path (hooks stay on):

```bash
git add -- <paths>
git commit -m "docs: deepen plan <feature-name>" -- <paths>
```

## Output

Report which tasks changed and why, any decision the user has to make, and the next step: `/workflows:work <plan-path>`.
