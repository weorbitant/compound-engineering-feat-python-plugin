---
name: resolve-todos
description: Resolve CLI todos, in parallel where they are independent
argument-hint: "[optional: specific todo ID or pattern] [--non-interactive]"
disable-model-invocation: true
---

# Resolve Todos

Resolve the unresolved todo files under `todos/` (or those matching the ID or pattern in the arguments), verify the result, and commit it. File names and statuses are defined in `${CLAUDE_PLUGIN_ROOT}/skills/file-todos/SKILL.md`.

## 1. Read and order

Read the todos and their `dependencies:`. A todo waits for the ones it depends on, and for any that changes the same code first (a rename before its uses).

**Protected artifacts.** Skip a todo that recommends deleting, removing or gitignoring one of the paths in `/workflows:review` Step 6 (`docs/plans/`, `docs/superpowers/plans/`, `docs/superpowers/specs/`, legacy `docs/solutions/`, and the same paths under each service): these are pipeline artifacts, kept on purpose. Close it as in step 4, with "won't fix: protected artifact" in the Work Log.

## 2. Resolve

Apply `superpowers:receiving-code-review` before changing code: a todo is a claim to check, not an order.

Resolve small todos directly. Delegate when several sizeable todos are independent: one `py-micro-superpowers:workflow:pr-comment-resolver` agent per group, dispatched in one message. Agents share this checkout, so todos that touch the same file belong to the same group. Each prompt contains the todo file paths, the `superpowers:receiving-code-review` instruction, and the `<focus_context>` block (from the `microservice-focus` skill) in a multi-service repo.

## 3. Verify

Once everything is in place, run the tests of the affected services. Fix what the changes broke; if a todo still fails after two attempts, revert its change, leave it open and report the failure.

## 4. Close and commit

- For each resolved todo: add a Work Log entry with the result, rename the file to `{id}-complete-{priority}-{desc}.md`, and set `status: complete`. A todo that was not resolved keeps its status, with the reason in its Work Log.
- Commit the changes.
- Ask the user before running `git push`. In pipeline mode (`--non-interactive` in arguments), never ask: skip the push and report the branch as unpushed.

Report what was resolved, what was not and why.
