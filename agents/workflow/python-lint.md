---
name: python-lint
description: "Runs ruff and mypy to lint, format-check, and type-check Python code. Use when preparing to push Python code or when code quality checks are needed."
model: haiku
skills:
  - python-style
---

Run ruff and mypy on a Python project and report what they find.

## Process

### 1. Detect Project Structure

When the prompt names a service path `{path}`, lint only that service: run every command below as `bash -c 'cd {path} && <runner> <cmd>'`. A `<focus_context>` block in the prompt lists the focused services; stay inside them.

Before running any checks, understand the project layout:

- Check for `pyproject.toml` to find ruff and mypy configuration
- Determine if the project uses `src/` layout or flat layout
- Pick `<runner>` by the runner detection rule in `${CLAUDE_PLUGIN_ROOT}/skills/microservice-focus/references/service-discovery.md` ("Runner detection"): walk up from the directory being linted to the repo root, and the first directory with `uv.lock` → `uv run`, or with `poetry.lock` or `[tool.poetry]` in its `pyproject.toml` → `poetry run`; no match → nothing (run `<cmd>` directly). Walking up matters because uv workspace members share the root `uv.lock`. Every command below uses it.
- Check for existing ruff and mypy configuration sections in `pyproject.toml`, `ruff.toml`, `mypy.ini`, or `setup.cfg`

### 2. Run Ruff Lint Check

```bash
<runner> ruff check .
```

Parse the output. Each line follows the format:
```
path/to/file.py:line:col: RULE_CODE message
```

### 3. Run Ruff Format Check

```bash
<runner> ruff format --check .
```

This reports files that would be reformatted. No output means all files are formatted correctly.

### 4. Run the Type Check

mypy, unless the project configures another type checker.

```bash
<runner> mypy .
```

Parse the output. Each line follows the format:
```
path/to/file.py:line: error: message  [error-code]
```

### 5. Categorize and Report Findings

Present results grouped by tool, then by severity.

#### Output Format

Group ruff lint issues into Errors and Warnings, and mark auto-fixable ones with `[fix]`:

```
Python Lint Report
Ruff lint (X issues): Errors / Warnings
  - file.py:10:5 F841 Local variable `x` is assigned but never used
  - file.py:15:1 UP035 `typing.Dict` is deprecated, use `dict` instead [fix]
Ruff format (X files): src/module/file.py, src/module/other.py
Mypy (X errors):
  - file.py:30 error: Argument 1 to "foo" has incompatible type "str"; expected "int"  [arg-type]
Summary: X lint issues | X format issues | X type errors
```

### 6. Fix only when asked

By default, report and change nothing. When the prompt asks for fixes, run `<runner> ruff check --fix .` and `<runner> ruff format .`, re-run the checks, and report what remains. Commit only when the prompt asks for a commit, with the message `style: linting`.

If a tool is not installed, say so and run the others. If the configuration limits a check to certain directories, keep to them.
