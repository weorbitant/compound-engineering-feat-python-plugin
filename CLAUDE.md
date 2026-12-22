# py-micro-superpowers Plugin Development

Contributor rules for this repo. User-facing behaviour and configuration are documented in [README.md](README.md): see its [Configuration](README.md#configuration), [Microservice Support](README.md#microservice-support) and [Pipeline mode](README.md#pipeline-mode) sections. Don't duplicate them here.

## Versioning Requirements

**IMPORTANT**: Every change to this plugin MUST bump the version and update every place `scripts/validate.sh` check 9 compares:

1. **`.claude-plugin/plugin.json`** `version` (semver)
2. **`.claude-plugin/marketplace.json`**: the `py-micro-superpowers` plugin entry's `version`
3. **`README.md`**: the version badge (`version-X.Y.Z-`) and the `**Current version: X.Y.Z**` line
4. **`CHANGELOG.md`**: a new first `## [X.Y.Z] - YYYY-MM-DD` entry (Keep a Changelog format)
5. **`package.json`** `version` (the OpenCode package)
6. **Each mod**: `mods/<mod>/.claude-plugin/plugin.json` `version` must equal its entry in `marketplace.json` (see Versioning the mod)

Also verify the README component counts and tables.

### Version Bumping Rules

- **MAJOR** (1.0.0 → 2.0.0): Breaking changes, major reorganization
- **MINOR** (1.0.0 → 1.1.0): New agents, commands, or skills
- **PATCH** (1.0.0 → 1.0.1): Bug fixes, doc updates, minor improvements

### Versioning the mod

`mods/services-pane` is versioned on its own: bump `mods/services-pane/.claude-plugin/plugin.json` and its `services-pane` entry in `.claude-plugin/marketplace.json` together. The mod has no changelog of its own; record its changes in the root `CHANGELOG.md` entry.

### Pre-Commit Checklist

Before committing ANY changes:

- [ ] Version bumped in every location listed above
- [ ] CHANGELOG.md updated with changes
- [ ] README.md component counts, badges and tables (agents, commands, skills) accurate
- [ ] plugin.json description states the current counts (check 7)
- [ ] `./scripts/validate.sh` passes
- [ ] `uvx --from shellcheck-py shellcheck --severity=error scripts/*.sh scripts/tests/*.sh` passes

CI (`.github/workflows/validate.yml`) runs on pull requests and on pushes to `main`, with three jobs:
- **validate**: `scripts/validate.sh` (needs `node` for check 21), then shellcheck at error severity.
- **mod**: installs a pinned Claude Code, runs `claude plugin validate .` and `claude plugin test mods/services-pane`.
- **example**: installs Poetry and runs pytest, ruff and mypy in each `examples/monorepo` service.

### Directory Structure

```
agents/
├── review/     # Code review agents (read-only)
├── research/   # Research and analysis agents (read-only)
└── workflow/   # Workflow automation agents

commands/
├── workflows/  # Core workflow commands (workflows:brainstorm, workflows:plan, ...)
└── *.md        # Utility commands

skills/<name>/SKILL.md   # One directory per skill
mods/services-pane/      # Optional mod, versioned separately
index.js, package.json   # OpenCode V2 adapter
scripts/                 # validate.sh, check-dependencies.sh (SessionStart hook), sandbox.sh, tests/
examples/monorepo/       # Demo services; CI tests them
docs/                    # Design records of past releases (see docs/README.md), not user docs
```

## OpenCode Adapter

`index.js` registers `agents/`, `commands/` and `skills/` in OpenCode V2 when it loads, under the names Claude Code uses. There is no second copy: a new component needs no change there. Write prompts with Claude Code's tool names; the `TOOLS` note in `index.js` maps them, so add a line there when a prompt starts using another Claude-only tool. `parse()` reads only `key: value` and `- item` list frontmatter.

To try a change, put this checkout's absolute path in the `plugins` list of a project's `opencode.json`.

## Agent Dispatch Names

Claude Code namespaces plugin agents by their subdirectory under `agents/`, so `agents/<dir>/<name>.md` is dispatched as `subagent_type: "py-micro-superpowers:<dir>:<name>"` (e.g. `py-micro-superpowers:review:python-quality-reviewer`). The flat `py-micro-superpowers:<name>` form fails with "Agent type not found". Skills stay flat: `py-micro-superpowers:<skill>` for `skills/<skill>/SKILL.md`.

Roster entries (`review_agents` in `py-micro-superpowers.local.md`, setup defaults) stay bare names. Commands resolve them: `${CLAUDE_PLUGIN_ROOT}/agents/<dir>/<name>.md` → `py-micro-superpowers:<dir>:<name>`; project `.claude/agents/<name>.md` → `<name>`. `scripts/validate.sh` check 16 fails on flat agent refs.

## Command Naming Convention

**Workflow commands** use `workflows:` prefix to avoid collisions with built-in commands:
- `/workflows:brainstorm` - Explore requirements and write a spec
- `/workflows:plan` - Create implementation plans
- `/workflows:work` - Execute a plan behind the Python quality gate
- `/workflows:review` - Run the Python reviewer roster plus the baseline reviewer

**Why `workflows:`?** Claude Code has built-in `/plan` and `/review` commands. Using `name: workflows:plan` in frontmatter creates a unique `/workflows:plan` command with no collision.

## Adding Components

### Writing prompts

Agents, commands and skills run on current Claude models (`opus`, `sonnet` and `haiku` resolve to the newest of each tier). Based on [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/):

- Give the goal, the reasons and the completion criteria. Number steps only where the order matters, and keep exact commands for fragile operations.
- State a rule once, in normal case, with its reason. To get more depth, raise effort; don't add emphasis, "be thorough" or scripted reasoning (`<thinking>` tags, "first pass, second pass").
- Say when delegation pays off instead of requiring it. Agents that edit share one checkout: never split one file between two.
- Check finished work once against stated criteria, and bound every retry loop.
- Reviewers report everything with a confidence; the command that merges the findings filters.
- Put routing cues in the agent's `description`. The body reaches only the dispatched agent, so example dialogues there route nothing (check 20).

### Adding an agent

- File: `agents/<review|research|workflow>/<name>.md`; frontmatter `name:` equals the filename and `description:` is set (check 2).
- Review and research agents (check 14): frontmatter `disallowedTools:` lists `Edit` and `Write` (existing agents use `Edit, Write, NotebookEdit`), and the body mentions `<focus_context>`. Review agents also preload the contract: `skills:` includes `review-contract`.
- `model:` tier: `opus` for high-stakes judgment (architecture, security, migrations, performance, spec flow), `sonnet` for domain review and research, `haiku` for mechanical work.
- Add its row to the README agent table and update the counts (badge, headings, plugin.json and marketplace.json descriptions).
- If `/setup` should include it, add it to the defaults and stack rules in `skills/setup/references/stack-detection.md`.

### Adding a skill

Follow the Skill Compliance Checklist below, add it to the README skills table, and update the counts.

### Adding a command

Put workflow commands in `commands/workflows/` with `name: workflows:<x>`, utilities in `commands/`. Frontmatter needs a non-empty `description:` (check 10). Add it to the README and update the counts.

### Renaming or removing a component

1. Add a row to the table in `skills/setup/references/legacy-names.md` (old name, kind, new name or "removed"). Check 19 then fails on the old name anywhere except that table, `CHANGELOG.md` and `docs/`; config readers resolve it through the table.
2. Add a bullet to the CHANGELOG entry's "Upgrading" section.

## Validation Checks

`./scripts/validate.sh` runs these; any failure fails CI. Checks 8 (`claude plugin validate` part) and 12 need a local `claude` CLI and are skipped silently without it.

| # | Checks |
|---|--------|
| 1 | Skill frontmatter: `name` equals the directory, `description` present |
| 2 | Agent frontmatter: `name` equals the filename, `description` present |
| 3 | No bare backtick refs to `references/`, `assets/` or `scripts/` in a SKILL.md |
| 4 | Links from a SKILL.md to bundled files resolve (unlinked bundled files only warn) |
| 5 | Python scripts under `skills/*/scripts/` compile |
| 6 | A fixed list of stale names never reappears |
| 7 | `plugin.json` description states the agent, command and skill counts found on disk |
| 8 | Each mod manifest parses with `name` and `version`; `hooks.json` modules exist; `claude plugin validate` per mod |
| 9 | Versions match: plugin.json, package.json, marketplace entries, README badge and "Current version", first CHANGELOG heading, mods |
| 10 | Command frontmatter: non-empty `description`, and non-empty `name` when set |
| 11 | SKILL.md under 20000 bytes; description at most 1024 characters |
| 12 | `claude plugin validate .` |
| 13 | `scripts/tests/check-dependencies.test.sh` passes |
| 14 | Review/research agents are read-only and mention `<focus_context>`; review agents preload `review-contract` |
| 15 | No stale tool names in commands, agents or skills |
| 16 | References resolve: slash commands, `superpowers:<skill>`, plugin skills and `py-micro-superpowers:<dir>:<agent>`; flat agent refs fail |
| 17 | No hardcoded config dir; use `${CLAUDE_CONFIG_DIR:-$HOME/.claude}` |
| 18 | Skill description starts with "Use when", is at most 1024 characters, and the skill sets no `model:` |
| 19 | Leftover names (a fixed word list plus every old name in `legacy-names.md`) appear only in that table, `CHANGELOG.md`, `docs/` and `mods/`; the README fork-credit line is exempt by hash, so keep it byte-identical |
| 20 | No `<examples>` block in an agent body, and no `<thinking>`, `<scratchpad>` or `<brainstorm>` tags in agents, commands or skills |
| 21 | `scripts/tests/opencode-adapter.test.mjs` passes: every component registers in OpenCode under the name the prompts use (skipped without `node`) |

## Skill Compliance Checklist

When adding or modifying skills, verify compliance with the official skill spec (see `superpowers:writing-skills`):

### YAML Frontmatter (Required)

- [ ] `name:` present and matches directory name (lowercase-with-hyphens)
- [ ] `description:` present and starts with "Use when" and states triggering conditions only, not what the skill does or how (agents follow a summary instead of reading the skill); under 1024 characters
- [ ] No `model:` key

### Reference Links (Required if references/ exists)

- [ ] All files in `references/` are linked as `[filename.md](./references/filename.md)`
- [ ] All files in `assets/` are linked as `[filename](./assets/filename)`
- [ ] All files in `scripts/` are linked as `[filename](./scripts/filename)`
- [ ] No bare backtick references like `` `references/file.md` `` - use proper markdown links

### Writing Style

- [ ] Use imperative/infinitive form (verb-first instructions)
- [ ] Avoid second person ("you should") - use objective language ("To accomplish X, do Y")

### Quick Validation Command

```bash
# Check for unlinked references in a skill
grep -E '`(references|assets|scripts)/[^`]+`' skills/*/SKILL.md
# Should return nothing if all refs are properly linked

# Check description format - should start with "Use when…" (triggering conditions only)
grep -E '^description:' skills/*/SKILL.md
```

## Microservice Mode

Multi-service mode is opt-in: it turns on when service discovery finds two or more services or `--services` is passed, and plans with `services:` frontmatter run in dependency order. Discovery and runner rules live in [service-discovery.md](skills/microservice-focus/references/service-discovery.md); link to it instead of restating them. The Focus Gate protocol and the `<focus_context>` template live in the `microservice-focus` skill; workflow commands invoke that skill once instead of inlining the logic.

### Focus Context Propagation

When spawning sub-agents via the Agent tool, include a standardized `<focus_context>` block:

```
<focus_context>
  services: service-a (./service-a), service-b (./service-b)
  dependencies:
    - service-a depends on lib-common (shared DTOs)
</focus_context>
```

All commands and skills MUST include this block when spawning sub-agents to prevent focus loss in nested delegation chains. Exception: superpowers' own executor implementer and reviewer subagents (`subagent-driven-development`, `executing-plans`) don't get it; they get the service slice from the plan header instead.

### Pipeline Mode

Workflow commands accept `--services` and `--non-interactive`; `/resolve-todos`, `resolve-pr-parallel` and `/setup` also honor `--non-interactive`. Rules:
- Pipeline mode is on only when `--non-interactive` is present.
- In pipeline mode (`--non-interactive`), never call AskUserQuestion.
- `--services` alone skips only the focus gate (service selection); every other question is still asked.
- `--non-interactive` without `--services` uses every discovered service, with no prompts.

## Interaction Style

- Do NOT be a yes-man. If the user's idea is wrong, say so clearly and explain why.
- Challenge assumptions — propose better alternatives when you see them.
- If the user asks for something that will cause problems (bad architecture, wrong pattern, fragile code), push back before implementing.
- Be direct and honest, even if it means disagreeing. A wrong decision caught early saves hours of rework.
