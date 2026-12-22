# Demo monorepo

Three tiny FastAPI services for trying py-micro-superpowers end to end. They keep all state in memory, so no database is needed.

| Service | Role | Depends on |
|---------|------|------------|
| `lib-common` | Shared Pydantic models (`Money`, `OrderDTO`, `OrderStatus`) | — |
| `orders` | Create and read orders, mark them paid | `lib-common` |
| `payments` | Capture a payment for an order (calls `orders` over HTTP) | `lib-common`, `orders` |

## Setup

Don't work in this folder directly. The workflow commands create branches and commits, and here they would land in the plugin's own repository. Make a throwaway copy instead:

```bash
./scripts/sandbox.sh --install          # from the plugin repo root
cd <printed path> && claude --plugin-dir <plugin repo root> --plugin-dir <plugin repo root>/mods/services-pane
```

The sandbox is its own git repo. Its `origin` is a local bare repo created next to it (`<printed path>-origin.git`), so default-branch detection and `git push` work. It is not GitHub, so nothing can open a pull request there.

Requirements: git, Poetry 2.x, Python 3.12+, `pre-commit`, and the `superpowers` plugin (v7.1.0 or later, from `obra/superpowers-marketplace`) installed in Claude Code.

## Walkthrough

The suggested feature touches all three services: **"Add refunds: payments can refund a captured payment, and the order moves to a `refunded` status."**

| # | Run | Check |
|---|-----|-------|
| 1 | `/workflows:brainstorm add refunds across orders and payments` | The focus gate lists all three services. Brainstorming sizes it as a small change or a project, writes the spec, then hands control back instead of starting plan writing. Spec copies land in `{service}/docs/superpowers/specs/`, and the root copy is deleted. |
| 2 | `/workflows:plan <spec path>` | Per-service plans under `{service}/docs/superpowers/plans/`, each with its own `**Spec:**` link and its own Review Focus items. A `services:` dependency graph sits in the root plan's frontmatter. It stops at the Subagent-driven / Native question without executing. |
| 3 | `/workflows:work <root plan> --method native` | Work happens in one worktree on a feature branch. Waves run in order (`lib-common` first), one executor run per service plan. The Python quality gate (pytest, ruff, mypy, pre-commit) runs per service. Then `superpowers:finishing-a-development-branch` asks how to finish: pick **Keep the branch as-is**. "Push and create a Pull Request" pushes the branch, but `gh pr create` fails against the local `origin`. To skip the question, add `--no-ship`: the run stops after the quality gate. |
| 4 | `/workflows:review` on the feature branch (in the worktree from step 3) | The roster from `py-micro-superpowers.local.md` runs in parallel with `code-simplicity-reviewer` and superpowers' baseline reviewer. Findings are reported inline; no `todos/` is written unless you pass `--todos`. "Declined to judge" items are listed for you to decide. |

For a quicker check of the size outcomes, try `/workflows:brainstorm rename OrderDTO.item to OrderDTO.sku`. It should land in a smaller outcome: a build outcome (built at once, no spec, then the light gate runs ruff, mypy and pytest) or a small change (a short spec).

Clean up with the `rm -rf` line `sandbox.sh` printed; it removes the sandbox and its `origin`.

## Checks by hand

```bash
for s in lib-common orders payments; do (cd $s && poetry run pytest -q && poetry run ruff check . && poetry run mypy .); done
```
