# Legacy Names (4.x → 5.0.0)

Components removed or renamed in 5.0.0. Command names are bare, except the changelog command, written with its leading slash so the leftover guard does not also match `CHANGELOG.md`. A 4.x `py-micro-superpowers.local.md` may still list the old names; every reader of that file resolves them through this table instead of failing.

| Old name | Kind | Now |
|---|---|---|
| data-integrity-guardian | agent | migration-reviewer |
| deployment-verification-agent | agent | migration-reviewer |
| bug-reproduction-validator | agent | removed — use /reproduce-bug |
| agent-native-reviewer | agent | removed |
| design-iterator | agent | removed |
| design-implementation-reviewer | agent | removed |
| django-async | skill | celery-channels |
| fastapi-sqlalchemy | skill | sqlalchemy-patterns |
| agent-browser, agent-native-architecture, frontend-design, gemini-imagegen, rclone, document-review | skill | removed |
| resolve_todo_parallel | command | /resolve-todos |
| resolve_parallel | command | removed — use superpowers:dispatching-parallel-agents |
| create-agent-skill, heal-skill | command | removed — use superpowers:writing-skills |
| feature-video, test-browser, agent-native-audit, generate_command | command | removed |
| /changelog | command | removed |
| compound-engineering.local.md | config file | py-micro-superpowers.local.md (still read as a fallback) |

## Applying this table

Never edit the user's config file while applying the table (only `/setup` rewrites it, and only after asking).

**Config file.** Read `py-micro-superpowers.local.md`. If it does not exist but the legacy config file from the table does, read that instead; the schema is the same.

**`review_agents` / `plan_review_agents` (Kind = agent).** Before resolving roster names to a `subagent_type`:

1. A name whose "Now" is another agent is replaced by that agent. Print one line: `Roster: <old> → <new> (renamed in 5.0.0)`.
2. A name whose "Now" starts with "removed" is dropped. Print one line: `Roster: <old> skipped (removed in 5.0.0)`.
3. Deduplicate the resulting roster, keeping the first occurrence: two old names that map to the same agent, or an old name whose replacement is already listed, dispatch that agent once.

**`workflow_skills.<workflow>` (Kind = skill).** For each listed name:

1. A name whose "Now" is another skill loads that skill instead (once, even if also listed under its new name). Print one line: `Skill: <old> → <new> (renamed in 5.0.0)`.
2. A name whose "Now" is "removed" is skipped. Print one line: `Warning: skill <old> skipped (removed in 5.0.0)`.
3. A name in neither this table nor any skill location (this plugin's `skills/`, project `.claude/skills/`, the user's skills directory) is skipped. Print one line: `Warning: skill <name> not found, skipped`.

A skipped name is a warning, never an error: the workflow continues with the remaining skills.
