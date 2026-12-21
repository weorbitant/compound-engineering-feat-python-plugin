---
name: reproduce-bug
description: Reproduce and investigate a bug using logs and code inspection
argument-hint: "[GitHub issue number]"
disable-model-invocation: true
---

# Reproduce Bug Command

Look at github issue #$ARGUMENTS and read the issue description and comments.

Before reproducing anything, invoke the `superpowers:systematic-debugging` skill and follow it.

## Phase 1: Log Investigation

Run the following research agents in parallel (Agent tool) to investigate the bug:

1. Agent `py-micro-superpowers:research:repo-research-analyst` (issue_description)
2. Agent `py-micro-superpowers:research:git-history-analyzer` (issue_description)

Include the `<focus_context>` block (from the `microservice-focus` skill) in each spawned agent's prompt so the agents stay scoped to the relevant service(s).

Think about the places it could go wrong looking at the codebase. Look for logging output we can look for.

Run the agents again to find any logs that could help us reproduce the bug.

Keep running these agents until you have a good idea of what is going on.

## Phase 2: Document Findings

**Reference Collection:**

- [ ] Document all research findings with specific file paths (e.g., `src/apps/payments/views.py:42`)
- [ ] Document the exact reproduction steps

## Phase 3: Report Back

Add a comment to the issue with:

1. **Findings** - What you discovered about the cause
2. **Reproduction Steps** - Exact steps to reproduce (verified)
3. **Relevant Code** - File paths and line numbers
4. **Suggested Fix** - If you have one
