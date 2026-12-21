# Focus Gate Protocol

This file documents the interactive prompting protocol when multiple services exist but the user has not specified `--services`.

## Step 0: Detect existing `<focus_context>`

Check the conversation history for an existing `<focus_context>...</focus_context>` block set by a prior invocation of this skill.

If `--services` was also provided in the current invocation, that takes precedence — skip this step and use Step 1 instead.

If a `<focus_context>` block is found (and no `--services` override is present):

1. Parse the `services:` line to extract the focused service names.
2. Treat those names as the focused set; skip Steps 1-3 (no rediscovery, no interactive prompt).
3. Proceed to Step 4 only if any per-service context (description, stack, or structure) appears stale or missing from the prior block; otherwise reuse the prior `<focus_context>` contents and return immediately.

## Step 1: Discovery

Apply the discovery rules in [service-discovery.md](./service-discovery.md) (uv workspace `members` globs expanded to directories with a `pyproject.toml`, minus `exclude`, first; then `*/pyproject.toml` and `services/*/pyproject.toml`). Each match is a candidate service; strip the trailing `/pyproject.toml` to get the name.

If discovery returns 0 or 1 results, the repo is single-service. Return without prompting.

**Pipeline branch:** with `--non-interactive` and no `--services`, skip Steps 2-3: every discovered service (2+) is the focused set. Go to Step 4 without calling `AskUserQuestion`.

## Step 2: Prompt

If 2 or more services are discovered, use `AskUserQuestion` with `multiSelect: true`. Phrase the question to match the command context:

- `/workflows:brainstorm` → "Which services are relevant to this brainstorm?"
- `/workflows:plan` → "Which services are involved in this plan?"
- `/workflows:work` → "Which services does this work touch?"
- `/workflows:review` → "Which services should be reviewed?"

List discovered services as options. Each option's `label` is the service name; the `description` is a one-line summary from the context-load rule below, or "Python service" as a fallback.

## Step 3: Validate the user's selection

If the user selects nothing or hits cancel, halt with: "No services selected. Re-invoke the command with `--services <list>` or pick services when prompted."

If the user selects a subset, treat those as the focused services and proceed.

## Step 4: Load per-service context

For each focused service, in parallel where possible:

1. Read `{service}/CLAUDE.md` if it exists, else the first 50 lines of `{service}/README.md`.
2. Read `{service}/pyproject.toml` — extract `name`, Python version (PEP 621 `requires-python`, falling back to poetry's `python`), and the dependency list.
3. Run `Glob("{service}/src/*/")` to enumerate top-level packages (apps, modules).

Cache these loads — the same focused service may be referenced multiple times in the focus-context block.

## Pipeline mode

Pipeline mode is on only when `--non-interactive` is in the command arguments. In pipeline mode, **never call `AskUserQuestion`**. With `--non-interactive` and `--services`, use the given list. With only `--non-interactive`, use every discovered service when discovery finds 2+, else single-service mode.

`--services` on its own is not pipeline mode: it skips this gate (the given list is the focused set), and the calling command still asks its other questions.
