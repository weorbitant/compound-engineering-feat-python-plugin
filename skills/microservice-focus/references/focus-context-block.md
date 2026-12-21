# `<focus_context>` Block — Template and Propagation Rules

## Canonical template

```
<focus_context>
  services: <name-1> (./<name-1>), <name-2> (./<name-2>)

  <name-1>:
    description: [from CLAUDE.md or README — what this service does]
    stack: [e.g., Django 5.0, Celery, PostgreSQL — derived from pyproject.toml]
    structure: [e.g., src/orders/, src/pricing/, src/shared/]

  <name-2>:
    description: [from CLAUDE.md or README — what this service does]
    stack: [e.g., FastAPI, SQLAlchemy 2.0, Redis]
    structure: [e.g., src/payments/, src/webhooks/]

  dependencies:
    - <name-2> depends on <name-1> (event schema)
    - both depend on lib-common (shared DTOs)
</focus_context>
```

## Construction rules

1. **`services:` line** lists all focused services with their paths in the format `<name> (./<name>)`.
2. **Per-service block** for each focused service includes `description`, `stack`, and `structure`. Pull these from the per-service context loaded in [focus-gate.md](./focus-gate.md).
3. **`dependencies:` section** lists internal dependencies cross-referenced from `pyproject.toml` files. Format each as a single line stating "X depends on Y (reason)". See [service-discovery.md](./service-discovery.md) for cross-reference logic.
4. **Omit any section** for which there is no data. An empty repo description, empty stack, or no detected dependencies = omit the line.

## Propagation rules

Inject the full `<focus_context>` block, near the top of the prompt and before any task description, into:

- The plugin's own agents (e.g. Python review agents spawned by `/workflows:review`) and any other `Agent`/`Task` dispatch the plugin owns.
- `superpowers:brainstorming` (builder check).
- `superpowers:writing-plans`.

Do **not** add the block to dispatches of `superpowers:subagent-driven-development` or `superpowers:executing-plans`. Superpowers 7.1 forbids extra context in their implementer and reviewer dispatches, and copies each plan's header (everything above the first `### Task`) into every task brief. Put each service's slice (path, stack, dependencies, test command) in the per-service plan header instead, so both executors pick it up from the plan.

## Stack-aware behavior expectation

Sub-agents that read this block should:

- Apply Django patterns only in services whose stack lists Django.
- Apply FastAPI patterns only in services whose stack lists FastAPI.
- Respect each service's test/lint command (often visible in its `pyproject.toml` scripts or `CLAUDE.md`).
- Use the dependency map to choose execution order in multi-step operations.

The wrapper command is not responsible for enforcing these — sub-agents act on the block.
