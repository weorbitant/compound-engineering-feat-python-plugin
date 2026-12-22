# services-pane

An optional mod for [py-micro-superpowers](../../README.md): a pane beside the chat that shows where each service in a monorepo stands during a multi-service `/workflows:plan` → `/workflows:work` run.

> **Early access.** This mod uses Claude Code's mod API, which is still changing. The main plugin does not depend on it; removing or breaking the mod never affects `/workflows:*`.

## Install

```
/plugin install services-pane@py-micro-superpowers
```

Open or close the pane with `/services`. It also opens by itself, once, when a new multi-service plan is written during the session; close it and it stays closed for that plan. On a terminal too narrow for it, a toast names the affected services instead.

The status line shows `🎯 affects 3: lib-common, orders, payments` until work starts, then progress (for example `🎯 affects 3 · 2 changed · 🚧 orders 1/4 · 🧪 tests ✗ payments`). It clears once the root plan is `status: completed`.

## What the pane shows

```
╭───────────────────────────────────────────────╮
│ 🔨 Building  🟢 running                       │
│ 🚀 orders · task 2 of 4: Refund endpoint      │
│ ▰▱▱▱▱ 4 of 12 tasks · 1 of 3 services done    │
│ 🤖 Implement Task 2: Refund endpoint · 3 min  │
│ 👉 next: payments                             │
╰───────────────────────────────────────────────╯
🌿 branch: feat/refunds · watching ../refunds
📋 plan: 2026-12-22-refunds.md
🎯 affects 3 of 4 services · 2 of 3 changed
🔍 reviewers (all): python-quality, code-simplicity · migration if migrations change
🌊 Wave 1
╭──────────────────────────────────────────────────────────────────────────╮
│ ▸ ✅ lib-common  📦 lib      Pydantic · 🐍 py≥3.12                       │
│      plan ▰▰▰▰▰ 3/3 ✓  +18 −0  1 file                                    │
╰──────────────────────────────────────────────────────────────────────────╯
🌊 Wave 2
╭──────────────────────────────────────────────────────────────────────────╮
│ ▾ 🚧 orders      🚀 service  FastAPI · 🐍 py≥3.12 · +fastapi             │
│      plan ▰▱▱▱▱ 1/4  +10 −0  2 files  🔥 changing now                    │
│   🔗 depends on lib-common: uses the REFUNDED status                     │
│   …                                                                      │
│ [ 🔍 Review ] [ 📋 Open plan ] [ 🔎 Show diff ] [ ✕ Close ]              │
╰──────────────────────────────────────────────────────────────────────────╯
🌊 Wave 3
╭──────────────────────────────────────────────────────────────────────────╮
│ ▸ ⚪ payments    🚀 service  FastAPI, HTTPX · 🐍 py≥3.12 · +fastapi      │
│      plan ▱▱▱▱▱ 0/5  no changes yet  ⏳ waiting on orders                │
╰──────────────────────────────────────────────────────────────────────────╯
💤 Not affected
╭──────────────────────────────────────────────────────────────────────────╮
│ ▸ ⚪ billing     🚀 service  Django · 🐍 py≥3.12                         │
│      🔁 retest: lib-common changed  ⚠ no django-reviewer                 │
╰──────────────────────────────────────────────────────────────────────────╯
```

Colours come from the Claude Code theme: green for done and passing, yellow for started, stale and warnings, red for failing tests, removed lines and missing reviewers.

The box at the top is what is happening now:

| Line | Meaning |
|------|---------|
| Stage | From the last workflow command: `💡 Brainstorming`, `📋 Planning`, `🔍 Reviewing`, `🚢 Finishing the branch`. During `/workflows:work`: `🔨 Building`, `🔎 Final review` (a service's tasks are done, its executor is reviewing the whole), `🚦 Quality gate` (every service's tasks are done), `🚢 Ready to ship`, `🎉 Shipped`. |
| State | `🟢 running`, `⏸ your turn`, `❓ waiting for your answer`, `🛑 stopped` (interrupted or failed). Agents still at work count as running. |
| Task | The task an executor took up last and has not completed, from its workspace in `.superpowers/sdd/`. |
| `🤖` | Agents running now, reviewers included, and for how long. |
| `👉 next` | The first planned service that has not started. |

Services are found with the main plugin's [discovery rules](../../skills/microservice-focus/references/service-discovery.md): uv workspace members, else `*/pyproject.toml` and `services/*/pyproject.toml`. The current plan is the newest root plan in `docs/superpowers/plans/` with a `services:` section; use **Switch plan** to pick another. The header names the branch and the watched checkout (the worktree where the plan's work is happening, else the session folder).

| Shown | Meaning |
|--------|---------|
| `Wave N` / `Not affected` | Run order from the plan's `depends_on`, then the services the plan leaves out. Services in a cycle are treated as independent (wave 1). |
| `✅` / `🚧` / `⚪` | Done / started / not started. |
| `▸` / `▾` | Details closed / open. |
| `📦 lib` / `🚀 service` | `lib` when the folder name starts with `lib-`. |
| `FastAPI, HTTPX · 🐍 py≥3.12` | Known technologies among the dependencies in `pyproject.toml` (up to four), and the Python version. |
| `reviewers (all)`, `+django` | Who may review: `review_agents` from `{service}/py-micro-superpowers.local.md`, else the root file. Shared reviewers are in the header; a row lists only its others. `/workflows:review` still skips the ones a diff does not touch. |
| `⚠ no django-reviewer` | A technology in the service has a matching reviewer that its roster lacks. |
| `plan ▰▱▱▱▱ 1/4` | Tasks complete out of tasks in the per-service plan. `✓` once the plan has `status: completed`. `no plan` when the service has no per-service plan file. |
| `+18 −0  1 file`, `2 new files` | Actual changes from git: merge-base with the default branch plus uncommitted, per service. Plans and specs under `docs/superpowers/` do not count. `git unavailable` outside a git repo. |
| `🔥 changing now` | Claude edited a file there in the last two minutes. |
| `🚦 checks pending` | Every task is complete, but the plan is not marked completed yet: the quality gate comes first. |
| `⚠ not in plan` | The service has changes but is not in the current plan's `services:`. |
| `⏳ waiting on X` | Dependencies not yet done. |
| `🔁 retest: X changed` | X, a direct or indirect dependency, changed after this service's last observed test run (or after its plan was completed). Not shown for a planned service still in progress, whose own work ends in the quality gate. |
| `🧪 tests ✓ · 2 min ago` | Last pytest run Claude made in that service, with its age (refreshed every 60 s while the pane is open). `(stale)` is added once files in the service change after the run, by any means: an edit Claude makes, or a file rewritten by a formatter, pre-commit hook or another tool (seen through the changed files' modification times). The status line marks a stale failing run the same way. Observed only; the mod never runs tests. |

Press a service to open its details inside its box, and press it again (or **Close**) to close them. One is open at a time. They show its description, what it depends on (with the plan's reason) and what uses it, its full reviewer list, its tasks with each planned file marked `✓` changed or `·` untouched, and its changed files, with `(unplanned)` on the ones no task names.

## Actions

- **Start work**: submits `/workflows:work <service plan> --services <service> --no-ship`, the same as typing it. Never passes `--method`. Hidden while the service is waiting, done, or has no plan.
- **Review**: submits `/workflows:review --services <service>` for a service with changes, naming the branch when the work is in another worktree. It reviews committed changes.
- **Ship**: shown once every service in the plan is done. Submits `/workflows:work <root plan>`, the ship-only run: with every per-service plan `status: completed`, it skips execution, runs the quality gate and hands the branch to finishing (one PR).
- **Open plan**: asks Claude to show the plan file.
- **Show diff**: asks Claude to summarize that service's changes.

Start work, Review and Ship go through the engine's command API, and are hidden when their command is not available in the session (for example when the main plugin is not installed). A press that fails shows a short toast.

## Limits

Read-only git (`rev-parse`, `merge-base`, `diff --numstat`, `ls-files`, `worktree list`). It never commits, edits files or runs tests. Without a plan that has `services:`, the pane lists services and actual changes but shows no waves and no actions. In a single-service repo it says `No services found (single-service repo).`
