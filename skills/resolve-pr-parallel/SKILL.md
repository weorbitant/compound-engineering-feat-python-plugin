---
name: resolve-pr-parallel
description: Use when addressing pull request review feedback, resolving review threads, or batch-fixing PR comments.
argument-hint: "[optional: PR number or current PR] [--non-interactive]"
disable-model-invocation: true
allowed-tools: Bash(gh *), Bash(git *), Bash(bash *), Read
---

# Resolve PR Comments

Resolve the unresolved review threads of a PR (the given number, or the current branch's PR), in parallel where they are independent.

## Workflow

### 1. Analyze

Fetch unresolved review threads using the GraphQL script:

```bash
bash ${CLAUDE_PLUGIN_ROOT}/skills/resolve-pr-parallel/scripts/get-pr-comments PR_NUMBER
```

This returns only unresolved, non-outdated threads with file paths, line numbers, and comment bodies.

If the script fails, fall back to:
```bash
gh pr view PR_NUMBER --json reviews,comments
gh api repos/{owner}/{repo}/pulls/PR_NUMBER/comments
```

### 2. Resolve

Apply `superpowers:receiving-code-review` before changing code. A thread that only asks a question needs an answer, not a change.

Resolve small threads directly. Delegate when several sizeable threads are independent: one `py-micro-superpowers:workflow:pr-comment-resolver` agent per group, dispatched in one message. Agents share this checkout, so threads on the same file belong to the same group. Each prompt contains the comments with their paths and lines, the `superpowers:receiving-code-review` instruction, and the `<focus_context>` block (from the `microservice-focus` skill) in a multi-service repo.

### 3. Verify and commit

Run the tests of the affected services once all changes are in place, fix what they broke, and commit with a message that references the PR feedback.

### 4. Push, then resolve threads

Ask the user before running `git push`. Resolve a thread only after the commit that addresses it is pushed: a resolved thread tells the reviewer that the fix is on the PR.

```bash
bash ${CLAUDE_PLUGIN_ROOT}/skills/resolve-pr-parallel/scripts/resolve-pr-thread THREAD_ID
```

Leave open the threads that were not addressed: questions, and changes you disagree with. List each with the proposed reply, so the user can decide what to post.

In pipeline mode (`--non-interactive` in arguments), never ask: skip the push, resolve no threads, and report the branch as unpushed with the thread IDs that are ready to resolve.

### 5. Confirm

After resolving, fetch the threads once more with `get-pr-comments`. Only the ones left open on purpose should remain; report any other.

## Scripts

- [get-pr-comments](./scripts/get-pr-comments) - GraphQL query for unresolved review threads
- [resolve-pr-thread](./scripts/resolve-pr-thread) - GraphQL mutation to resolve a thread by ID
