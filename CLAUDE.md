# py-micro-superpowers Plugin Development

## Versioning Requirements

**IMPORTANT**: Every change to this plugin MUST include updates to all three files:

1. **`.claude-plugin/plugin.json`** - Bump version using semver
2. **`CHANGELOG.md`** - Document changes using Keep a Changelog format
3. **`README.md`** - Verify/update component counts and tables

### Version Bumping Rules

- **MAJOR** (1.0.0 → 2.0.0): Breaking changes, major reorganization
- **MINOR** (1.0.0 → 1.1.0): New agents, commands, or skills
- **PATCH** (1.0.0 → 1.0.1): Bug fixes, doc updates, minor improvements

### Pre-Commit Checklist

Before committing ANY changes:

- [ ] Version bumped in `.claude-plugin/plugin.json`
- [ ] CHANGELOG.md updated with changes
- [ ] README.md component counts verified
- [ ] README.md tables accurate (agents, commands, skills)
- [ ] plugin.json description matches current counts
- [ ] `./scripts/validate.sh` passes (CI enforces it on push)

### Directory Structure

```
agents/
├── review/     # Code review agents
├── research/   # Research and analysis agents
└── workflow/   # Workflow automation agents

commands/
├── workflows/  # Core workflow commands (workflows:plan, workflows:review, etc.)
└── *.md        # Utility commands

skills/
└── <name>/SKILL.md   # One directory per skill
```

## Agent Dispatch Names

Claude Code namespaces plugin agents by their subdirectory under `agents/`, so `agents/<dir>/<name>.md` is dispatched as `subagent_type: "py-micro-superpowers:<dir>:<name>"` (e.g. `py-micro-superpowers:review:python-quality-reviewer`). The flat `py-micro-superpowers:<name>` form fails with "Agent type not found". Skills stay flat: `py-micro-superpowers:<skill>` for `skills/<skill>/SKILL.md`.

Roster entries (`review_agents` in `py-micro-superpowers.local.md`, setup defaults) stay bare names. Commands resolve them: `${CLAUDE_PLUGIN_ROOT}/agents/<dir>/<name>.md` → `py-micro-superpowers:<dir>:<name>`; project `.claude/agents/<name>.md` → `<name>`. `scripts/validate.sh` check 16 fails on flat agent refs.

## Command Naming Convention

**Workflow commands** use `workflows:` prefix to avoid collisions with built-in commands:
- `/workflows:plan` - Create implementation plans
- `/workflows:review` - Run comprehensive code reviews
- `/workflows:work` - Execute work items systematically

**Why `workflows:`?** Claude Code has built-in `/plan` and `/review` commands. Using `name: workflows:plan` in frontmatter creates a unique `/workflows:plan` command with no collision.

## Skill Compliance Checklist

When adding or modifying skills, verify compliance with the official skill spec (see `superpowers:writing-skills`):

### YAML Frontmatter (Required)

- [ ] `name:` present and matches directory name (lowercase-with-hyphens)
- [ ] `description:` present and starts with "Use when" and states triggering conditions only, not what the skill does or how (agents follow a summary instead of reading the skill); under 1024 characters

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

This plugin supports multi-service monorepos via an opt-in microservice mode.

### Activation

1. Pass `--services service-a,service-b` to any workflow command, OR let the Focus Gate auto-detect services via `Glob("*/pyproject.toml")`
2. Include `services:` YAML in plan frontmatter for dependency-aware execution

Without these, all workflows behave identically to single-service mode.

### Focus Context Propagation

When spawning sub-agents via the Agent tool, include a standardized `<focus_context>` block:

```
<focus_context>
  services: service-a (./service-a), service-b (./service-b)
  dependencies:
    - service-a depends on lib-common (shared DTOs)
</focus_context>
```

All commands and skills MUST include this block when spawning sub-agents to prevent focus loss in nested delegation chains. Exception: superpowers' own executor implementer and reviewer subagents (`subagent-driven-development`, `executing-plans`) don't get it; they get the service slice from the plan header instead. The full Focus Gate protocol and `<focus_context>` template now live in the `microservice-focus` skill. Workflow commands invoke that skill once instead of inlining the logic.

### Pipeline Mode

All workflow commands accept `--services` and `--non-interactive` arguments for automated invocation. Pipeline mode is on only when `--non-interactive` is present:
- `/workflows:brainstorm --services service-a,service-b --non-interactive "feature description"`
- When services are provided as arguments, skip the focus gate (service selection) entirely; `--services` alone does not suppress other questions
- `--non-interactive` without `--services` uses every discovered service, with no prompts
- In pipeline mode (`--non-interactive`), never call AskUserQuestion

### Doc Output in Multi-Service Mode

| Doc Type | Single Service | Cross-Service |
|----------|---------------|---------------|
| Specs | `docs/superpowers/specs/...` | `{service}/docs/superpowers/specs/...` per service |
| Plans | `docs/superpowers/plans/...` (or `{service}/docs/superpowers/plans/...`) | Root overview at `docs/superpowers/plans/...` + per-service plan files |

## Workflow Skills Configuration

Projects can inject additional skills into any workflow command via `py-micro-superpowers.local.md`. Add a `workflow_skills` key to the YAML frontmatter:

```yaml
---
workflow_skills:
  brainstorm: [django-patterns, my-company-domain]
  plan: [django-patterns]
  work: [django-patterns, pytest-patterns]
  review: [django-patterns, pytest-patterns]
---
```

Skills are **additive** — loaded alongside each command's built-in skills. Missing keys or empty lists mean no additional skills for that workflow. Run `/setup` to configure interactively, or edit the YAML directly.

Project-local skills in `.claude/skills/` can also be listed here by name.

## Interaction Style

- Do NOT be a yes-man. If the user's idea is wrong, say so clearly and explain why.
- Challenge assumptions — propose better alternatives when you see them.
- If the user asks for something that will cause problems (bad architecture, wrong pattern, fragile code), push back before implementing.
- Be direct and honest, even if it means disagreeing. A wrong decision caught early saves hours of rework.

