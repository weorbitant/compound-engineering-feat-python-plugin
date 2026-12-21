# Service Discovery & Dependency Cross-Reference

## Discovering services

Apply these rules in order and stop at the first that yields services:

1. **uv workspace.** If the root `pyproject.toml` has `[tool.uv.workspace]`, its `members` list holds globs (e.g. `"packages/*"`), not service names. Expand each glob relative to the repo root, keep only directories that contain a `pyproject.toml`, then drop every directory matched by a glob or path in the optional `exclude` list (a directory matching both is excluded). The workspace root itself is not a service.
2. **Directory scan.** Otherwise use `Glob("*/pyproject.toml")` plus `Glob("services/*/pyproject.toml")`.

Strip the `/pyproject.toml` suffix to get the service name and path:

```
service-a/pyproject.toml          →  service-a
services/billing/pyproject.toml   →  services/billing
```

If discovery returns 0 results: single-service mode (the repo may not be a Python project, or may not use per-service `pyproject.toml`).
If 1 result: single-service repo — return single-service mode.
If 2+ results: multi-service repo — proceed with focus gate.

## Reading service metadata

For each discovered service:

1. **Name and stack** — parse `{service}/pyproject.toml`. Extract:
   - Package name (from `[tool.poetry].name` or `[project].name`)
   - Python version from PEP 621 `requires-python`, falling back to poetry's `python`
   - Dependency list (from `[tool.poetry.dependencies]` or `[project].dependencies`)

   The stack summary in `<focus_context>` is derived from notable dependencies: `django`, `fastapi`, `celery`, `sqlalchemy`, `psycopg2`/`psycopg`, `redis`, `pydantic`, etc. Pick the 2-4 most architecturally significant ones.

2. **Description** — `{service}/CLAUDE.md` if it exists, else the first 50 lines of `{service}/README.md`; summarize in one line.

3. **Structure** — enumerate `{service}/src/*/` top-level dirs and list as comma-separated. Limit to ~5 entries; if more exist, suffix with `, ...`.

## Cross-referencing internal dependencies

To detect that service-b depends on service-a:

1. Build a list of all package names from the focused services (read from each `pyproject.toml`'s `name` field).
2. For each focused service, scan its `dependencies` list for entries that match another focused service's package name. In a uv workspace, also read `[tool.uv.sources]`, both the root `pyproject.toml`'s (it applies to every member) and the service's own (a member entry overrides the root entry for the same package): each entry `<pkg> = { workspace = true }` means `<pkg>` comes from the workspace member with that package name, not from an index; record a dependency on that member.
3. Record the dependency: "service-b depends on service-a".
4. Optionally infer the reason by reading the depending service's import statements or recent commits — leave blank if unknown.

## Runner detection

Commands run a service's tools as `bash -c 'cd {path} && <runner> <tool>'`. To pick `<runner>`, walk up from `{path}` to the repo root (inclusive), checking each directory in turn; the first match wins:

1. `uv.lock` exists → `uv run` (install: `uv sync`).
2. `poetry.lock` exists, or the directory's `pyproject.toml` has `[tool.poetry]` → `poetry run` (install: `poetry install`).

No match up to the repo root → no runner, bare `<tool>` (install: `pip install -e .`).

Walking up matters for uv workspaces: the whole workspace shares a single lockfile at the workspace root, so a member directory has no `uv.lock` of its own.

## Default branch

Commands that need the repo's default branch (`<default-branch>`) use `git symbolic-ref --short refs/remotes/origin/HEAD` with the leading `origin/` removed. If `refs/remotes/origin/HEAD` is missing, run `git remote set-head origin --auto` and retry; if that fails, take the branch from the `ref: refs/heads/<branch>\tHEAD` line of `git ls-remote --symref origin HEAD`. Stop and report only if both fail. Never assume `main`.

## Detecting `lib-*` shared libraries

Any service whose name starts with `lib-` is treated as a library candidate. If multiple focused services depend on `lib-common` (or similar), surface that as a "both depend on lib-common" line in `dependencies:`.

## Edge cases

- **Service has no `src/`** — list the top-level Python packages instead, or omit `structure:`.
- **Service has no `pyproject.toml`** — skip; it should not have been discovered in the first place.
- **Circular dependency between focused services** — record both directions, do NOT halt; let the consumer skill decide how to handle it.
- **Service named identically to a top-level project module** — disambiguate by path, not by name.
