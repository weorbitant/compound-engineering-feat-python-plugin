---
name: reproduce-bug
description: Reproduce a bug as a failing pytest test using logs and code inspection
argument-hint: "[GitHub issue number]"
disable-model-invocation: true
---

# Reproduce Bug Command

Look at github issue #$ARGUMENTS and read the issue description and comments.

Before reproducing anything, invoke the `superpowers:systematic-debugging` skill and follow it.

Deliverable: a failing pytest test in the affected service's `tests/`, named `test_reproduces_<slug>`, plus the command that runs it. Stop once the test fails for the stated reason. Do not fix the bug.

## Phase 1: Investigate

Extract from the issue: steps to reproduce, expected vs actual behavior, environment, and any error messages or stack traces.

Find the code path and form a hypothesis for the cause: read the code, the existing tests and fixtures for the intended behavior, any logging output, and the recent history of the files involved.

Do this directly when the issue points at the code. When it does not, delegate the search: `py-micro-superpowers:research:repo-research-analyst` to locate the behavior in an unfamiliar or multi-service repo, `py-micro-superpowers:research:git-history-analyzer` when the bug looks like a regression. Give them the issue text and, in multi-service mode, the `<focus_context>` block (from the `microservice-focus` skill).

If the cause is still unclear after the evidence at hand is exhausted, go on with the best-supported hypothesis and say so in the report.

## Phase 2: Write the failing test

Before writing the test, load the `py-micro-superpowers:pytest-patterns` skill (Skill tool).

Pick the affected service and the existing test module closest to the failing code (`<service>/tests/...`). Add `test_reproduces_<slug>` there, using existing fixtures and factories. Assert the expected behavior from the issue, so the test fails while the bug exists.

Detect the runner with the runner detection rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md` ("Runner detection"): walk up from `<service>` to the repo root; the first directory that matches decides (uv workspace members share the root `uv.lock`):

- `uv.lock` -> `uv run`
- `poetry.lock` or `[tool.poetry]` in its `pyproject.toml` -> `poetry run`
- no match up to the repo root -> bare

Run it:

```bash
bash -c 'cd <service> && <runner> pytest <path>::<test> -x'
```

Run it twice to confirm it fails consistently and for the stated reason (not an import error, fixture error or typo). Then vary the input once to check the failure is not incidental. For Django/FastAPI bugs, also check DB constraints and model/schema validation on the code path. Then classify the issue:

- **Confirmed**: the test fails for the reason in the issue
- **Cannot reproduce**: the test passes or the steps do not apply; record what was tried
- **Not a bug**: behavior matches the spec, tests or docs
- **Environment or data issue**: depends on configuration or specific data states; state which

Only a Confirmed bug yields a committed-ready failing test. For other classifications, remove the test and explain.

## Phase 3: Report Back

Add a comment to the issue with:

1. **Classification** - Confirmed / Cannot reproduce / Not a bug / Environment or data issue
2. **Findings** - What you discovered about the cause, with file paths and line numbers (e.g., `src/apps/payments/views.py:42`)
3. **Failing Test** - File path, test name, the exact run command and a short excerpt of the failure output
4. **Suggested Fix** - If you have one
