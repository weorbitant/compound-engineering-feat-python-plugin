# Services Pane: identity, affected and changed — design

**Status:** approved in conversation · 2026-12-22 · extends [the first pane design](2026-11-05-services-pane-design.md)

## Intent

Someone following a multi-service run should see, without asking Claude or opening files: what each service or library is and who reviews it, which ones the plan affects, and which ones have changed so far.

## What the person sees

- **Header:** plan, `affects 3 of 4 services · 1 of 3 changed`, and the reviewers every service shares, once.
- **Row:** status mark (`✅` done, `🚧` started, `⚪` not started), name, `service` or `lib`, technologies, Python version, and only the reviewers that differ from the shared ones. Below it: plan progress, changes, `changing now` (Claude edited a file there in the last 2 minutes), what it waits on, tests.
- **Not affected:** services the plan leaves out. Changes there keep the `⚠ not in plan` warning.
- **Boxes:** each service has its own; the open one's details and buttons are inside it, and it closes on a second press or with Close.
- **Selected service:** description, dependencies with the plan's reason, users, full reviewer list, tasks with each planned file marked changed or untouched, and changed files that no task planned.
- **Retest:** a service whose dependency (direct or not) changed after its last check says `retest: lib-common changed`. A planned service that is not done never says it: its own work ends in the quality gate.
- **Reviewer gap:** `⚠ no django-reviewer` when a technology has a matching reviewer that the service's roster lacks.
- **Review button:** runs `/workflows:review --services <service>` for a service with changes, naming the branch when the work is in another worktree.
- **After a plan:** the pane opens once when a new active plan appears during the session, and a pinned older plan gives way to it. Closed, it stays closed for that plan. If the terminal is too narrow, a toast names the affected services. The status line says `affects 3: lib-common, orders, payments` until work starts.

- **Now (added after the first try):** a box at the top with the current work: stage, state (running, your turn, waiting for an answer, stopped), open task, overall progress, running agents, next service. It comes from workflow commands and Skill calls, turn events, the engine's agent list and the executor's task briefs.
- **Look:** emojis, progress bars and theme colours (asked for after the first try).

## Rules

- Discovery follows `service-discovery.md`: uv workspace members (minus `exclude`), else `*/pyproject.toml` and `services/*/pyproject.toml`. A service is named by its path; a plan may use the unique last folder name.
- `lib` means the folder name starts with `lib-`.
- Files under `{service}/docs/superpowers/` are not changes.
- Reviewers come from `{service}/py-micro-superpowers.local.md`, else the root one, with 4.x names mapped. They are who *may* review: `/workflows:review` still skips the ones the diff does not touch. `code-simplicity-reviewer` always counts; `migration-reviewer` is noted as conditional.
- A completed root plan has no status line and no Ship.

## Approaches

1. **Read project files in the mod (picked).** Works before, during and after any command; needs a small `pyproject.toml` reader because mods have no TOML parser.
2. **Have `/workflows:plan` write a metadata file for the pane.** Simpler mod, but it goes stale and makes the main plugin serve the mod.
3. **Ask Claude to describe services.** Richer text, but costs tokens and is not live.

## Non-goals

Lint and type-check results, findings per service (next version). A drawn graph. Running tests from the pane. Changes to `/workflows:*`.
