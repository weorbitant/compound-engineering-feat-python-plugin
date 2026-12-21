---
name: resolve-todos
description: Resolve all pending CLI todos using parallel processing
argument-hint: "[optional: specific todo ID or pattern] [--non-interactive]"
disable-model-invocation: true
---

Resolve all pending todo files under `todos/` using parallel processing.

## Workflow

### 1. Analyze

Get all unresolved TODOs from the /todos/\*.md directory

If any todo recommends deleting, removing, or gitignoring a protected artifact, skip it and mark it as `wont_fix`. These are py-micro-superpowers pipeline artifacts that are intentional and permanent. Protected artifacts are the paths in `/workflows:review` Step 6: `docs/plans/`, `docs/superpowers/plans/`, `docs/superpowers/specs/`, legacy `docs/solutions/`, and the same paths under each service (`{service}/docs/...`).

### 2. Plan

Create a task list (TaskCreate/TaskUpdate) of all unresolved items grouped by type.Make sure to look at dependencies that might occur and prioritize the ones needed by others. For example, if you need to change a name, you must wait to do the others. Output a mermaid flow diagram showing how we can do this. Can we do everything in parallel? Do we need to do one first that leads to others in parallel? I'll put the to-dos in the mermaid diagram flow‑wise so the agent knows how to proceed in order.

### 3. Implement (PARALLEL)

Spawn a pr-comment-resolver agent for each unresolved item in parallel.

So if there are 3 comments, it will spawn 3 pr-comment-resolver agents in parallel. like this

1. Agent `py-micro-superpowers:workflow:pr-comment-resolver` (comment1)
2. Agent `py-micro-superpowers:workflow:pr-comment-resolver` (comment2)
3. Agent `py-micro-superpowers:workflow:pr-comment-resolver` (comment3)

Always run all in parallel subagents for each item. Include the `<focus_context>` block (from the `microservice-focus` skill) in each prompt. Each resolver subagent applies `superpowers:receiving-code-review` before changing any code.

### 4. Commit & Resolve

- Commit changes
- Remove the TODO from the file, and mark it as resolved.
- Ask the user before running `git push`, then push to remote. In pipeline mode (`--non-interactive` in arguments), never ask: skip the push and report the branch as unpushed.
