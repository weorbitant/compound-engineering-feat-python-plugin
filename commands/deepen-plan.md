---
name: deepen-plan
description: Enhance a plan with parallel research agents for each section to add depth, best practices, and implementation details
argument-hint: "[path to plan file]"
disable-model-invocation: true
---

# Deepen Plan - Power Enhancement Mode

## Introduction

**Note: The current year is 2026.** Use this when searching for recent documentation and best practices.

This command takes an existing plan (from `/workflows:plan`) and enhances its tasks with parallel research agents. Each major element gets its own dedicated research sub-agent to find:
- Best practices and industry patterns
- Performance optimizations
- Quality enhancements and edge cases
- Real-world implementation examples

The result is a deeply grounded, production-ready plan with concrete implementation details.

**Plan shape (superpowers 7.1).** Plans look like: `# Title`, header lines (`**Goal:**`, `**Architecture:**`, `**Tech Stack:**`, `**Spec:**`), `## Global Constraints`, `## Review Focus`, `---`, then `### Task N: ...` sections with `- [ ] **Step k: ...**` items. Superpowers' `task-brief` copies everything above the first `### Task` into every task's brief, and ends a task's brief at the next heading of equal or shallower depth. So anything added above the first task is paid for by every task, and any `##`/`###` heading after the last task is cut off from it and run by executors as a plan-level closing check. Section 6 and 7 rules follow from this.

**Multi-service plans:** if the plan has `services:` frontmatter or per-service tasks, invoke the `microservice-focus` skill to build a `<focus_context>` block, and include it in the prompt of every sub-agent spawned below.

## Plan File

<plan_path> #$ARGUMENTS </plan_path>

**If the plan path above is empty:**
1. Check for recent plans: `ls -la docs/superpowers/plans/ docs/plans/ 2>/dev/null` (the second path is for plans created before v3.0.0).
2. Ask the user: "Which plan would you like to deepen? Please provide the path (e.g., `docs/superpowers/plans/2026-05-25-feat-my-feature.md`)."

Do not proceed until you have a valid plan file path.

## Main Tasks

### 1. Parse and Analyze Plan Structure

<thinking>
First, read and parse the plan to identify each major section that can be enhanced with research.
</thinking>

**Read the plan file and extract:**
- [ ] Header lines (Goal, Architecture, Tech Stack, Spec) and Global Constraints
- [ ] Each `### Task N` and its steps
- [ ] Code examples and file references
- [ ] Acceptance criteria
- [ ] Technologies/frameworks mentioned (Django, FastAPI, SQLAlchemy, Celery, Pydantic, etc.)
- [ ] Domain areas (data models, APIs, security, performance, etc.)

**Create a task manifest:**
```
Task 1: [Title] - [Brief description of what to research]
Task 2: [Title] - [Brief description of what to research]
...
```

### 2. Discover and Apply Available Skills

<thinking>
Discover the in-scope skills at runtime and match them to plan tasks. Don't assume what skills exist.
</thinking>

**Step 1: Discover candidate skills (scoped, not exhaustive)**

```bash
CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"

# 1. This plugin's skills
ls "${CLAUDE_PLUGIN_ROOT}/skills/"

# 2. Project-local skills
ls .claude/skills/ 2>/dev/null

# 3. Skills listed in workflow_skills.plan (config frontmatter, see below);
#    resolve each name against the three locations above, then "$CFG/skills/"
```

Read the config by the "Config file" rule in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md`: `py-micro-superpowers.local.md`, or the legacy config file from that table when it does not exist. Before resolving the `workflow_skills.plan` names, apply the "Applying this table" rules in `${CLAUDE_PLUGIN_ROOT}/skills/setup/references/legacy-names.md` (renamed → new name with a note, removed or unknown → skipped with a warning).

Do not crawl other installed plugins. Only the sources above are in scope.

**Step 2: For each discovered skill, read its SKILL.md to understand what it does**

```bash
# For each skill directory found, read its documentation
cat [skill-path]/SKILL.md
```

**Step 3: Match skills to plan content**

For each skill discovered:
- Read its SKILL.md description
- Check if any plan sections match the skill's domain
- If there's a match, spawn a sub-agent to apply that skill's knowledge

**Step 4: Spawn a sub-agent for each matched skill**

For each skill that matches, spawn a separate sub-agent and instruct it to USE that skill.

For each matched skill, dispatch one Agent tool call with `subagent_type: "general-purpose"` and this prompt:
```
You have the [skill-name] skill available at [skill-path].

YOUR JOB: Use this skill on the plan.

1. Read the skill: cat [skill-path]/SKILL.md
2. Follow the skill's instructions exactly
3. Apply the skill to this content:

[relevant plan task or full plan]

<focus_context>[from microservice-focus, multi-service plans only]</focus_context>

4. Return the skill's full output

The skill tells you what to do - follow it. Execute the skill completely.
```

**Spawn the skill sub-agents in PARALLEL** (all Agent calls in a single message):
- 1 sub-agent per matched skill
- Each sub-agent reads and uses its assigned skill

**Each sub-agent:**
1. Reads its skill's SKILL.md
2. Follows the skill's workflow/instructions
3. Applies the skill to the plan
4. Returns whatever the skill produces (code, recommendations, patterns, reviews, etc.)

**Example spawns** (two Agent calls, both `subagent_type: "general-purpose"`):

- Prompt: "Use the django-patterns skill at `${CLAUDE_PLUGIN_ROOT}/skills/django-patterns`. Read SKILL.md and apply it to: [Django tasks of plan]"
- Prompt: "Use the security-patterns skill at `.claude/skills/security-patterns`. Read SKILL.md and apply it to: [full plan]"

Skip skills with no match to the plan; relevance beats volume.

### 3. Launch Per-Task Research Agents

<thinking>
For each task (or group of related tasks) in the plan, spawn dedicated sub-agents to research improvements. Use the Explore agent type for open-ended research.
</thinking>

**For each identified task, launch parallel research:** one Agent tool call per task, all in a single message, with `subagent_type: "Explore"` and this prompt:

```
Research best practices, patterns, and real-world examples for: [task topic].
[<focus_context> block, multi-service plans only]
Find:
- Industry standards and conventions
- Performance considerations
- Common pitfalls and how to avoid them
- Documentation and tutorials
Return concrete, actionable recommendations.
```

**Also use Context7 MCP for framework documentation:**

For any technologies/frameworks mentioned in the plan, query Context7:
```
mcp__plugin_py-micro-superpowers_context7__resolve-library-id: Find library ID for [framework]
mcp__plugin_py-micro-superpowers_context7__query-docs: Query documentation for specific patterns
```

**Use WebSearch for current best practices:**

Search for recent (2024-2026) articles, blog posts, and documentation on topics in the plan.

### 4. Discover and Run Review Agents

<thinking>
Discover the in-scope agents and run those relevant to the plan's technologies and domains.
</thinking>

**Step 1: Discover agents (scoped)**

```bash
# 1. This plugin's agents (review/ and research/ only; skip workflow/)
find "${CLAUDE_PLUGIN_ROOT}/agents/review" "${CLAUDE_PLUGIN_ROOT}/agents/research" -name "*.md"

# 2. Project-local agents
find .claude/agents -name "*.md" 2>/dev/null
```

Do not crawl other installed plugins. `agents/workflow/*` are orchestrators, not reviewers: skip them.

Plugin agents are dispatched by their namespaced name `py-micro-superpowers:<dir>:<agent-name>`, where `<dir>` is the subfolder the file was found in, e.g. `agents/review/security-sentinel.md` → `py-micro-superpowers:review:security-sentinel`. Project agents from `.claude/agents/<name>.md` are dispatched as `<name>`.

**Step 2: Read each agent's description** (the first lines of its file) to see what it reviews.

**Step 3: Launch the relevant agents in parallel**

Match agents to the plan's Tech Stack and task content (e.g. `fastapi-reviewer` for FastAPI tasks, `migration-reviewer` for schema changes; the cross-cutting `architecture-strategist`, `security-sentinel`, `performance-oracle` and `code-simplicity-reviewer` usually apply). Launch all selected agents in a SINGLE message with multiple Agent tool calls. Each call uses `subagent_type: "py-micro-superpowers:<dir>:<agent-name>"` for a plugin agent (e.g. `py-micro-superpowers:review:architecture-strategist`) or `subagent_type: "<name>"` for a project agent, with this prompt:

```
Review this plan using your expertise. Apply all your checks and patterns. Plan content: [full plan content]

<focus_context>[from microservice-focus, multi-service plans only]</focus_context>
```

**Step 4: Also run research agents** as Agent calls with these `subagent_type` values (`py-micro-superpowers:research:best-practices-researcher`, `py-micro-superpowers:research:git-history-analyzer`, `py-micro-superpowers:research:repo-research-analyst`) for relevant plan tasks, with the same `<focus_context>` block.

### 5. Wait for ALL Agents and Synthesize Everything

<thinking>
Wait for ALL parallel agents to complete - skills, research agents, review agents, everything. Then synthesize all findings into a comprehensive enhancement.
</thinking>

**Collect outputs from ALL sources:**

1. **Skill-based sub-agents** - Each skill's full output (code examples, patterns, recommendations)
2. **Research agents** - Best practices, documentation, real-world examples
3. **Review agents** - All feedback from every reviewer (architecture, security, performance, simplicity, etc.)
4. **Context7 queries** - Framework documentation and patterns
5. **Web searches** - Current best practices and articles

**For each agent's findings, extract:**
- [ ] Concrete recommendations (actionable items)
- [ ] Code patterns and examples (copy-paste ready)
- [ ] Anti-patterns to avoid (warnings)
- [ ] Performance considerations (metrics, benchmarks)
- [ ] Security considerations (vulnerabilities, mitigations)
- [ ] Edge cases discovered (handling strategies)
- [ ] Documentation links (references)
- [ ] Skill-specific patterns (from matched skills)

**Deduplicate and prioritize:**
- Merge similar recommendations from multiple agents
- Prioritize by impact (high-value improvements first)
- Flag conflicting advice for human review
- Group by plan task

### 6. Enhance Plan Tasks

<thinking>
Merge research findings into the task they inform, without changing the plan's structure or adding headings the executor would misread.
</thinking>

**Insertion rules (superpowers 7.1 briefs):**
- Research goes inside the task it informs, as a `#### Research insights` subsection at the end of that `### Task N` section, or into the spec file named on the `**Spec:**` line when it is plan-wide.
- Never add a `##` or `###` heading after the last `### Task`: it is cut off from the task's brief and run as a plan-level closing check.
- Do not add content above the first `### Task` beyond the summary in section 7: every task's brief carries it.
- Keep research inside the task terse: concrete recommendations and short snippets, not essays.

**Enhancement format for each task:**

```markdown
### Task N: [Original title]

[Original content and steps preserved]

#### Research insights

**Best Practices:**
- [Concrete recommendation]

**Performance Considerations:**
- [Optimization or metric to target]

**Implementation Details:**
```[language]
// Concrete code example from research
```

**Edge Cases:**
- [Edge case and how to handle]

**References:**
- [Documentation URL]
```

### 7. Add Enhancement Summary

Directly under the header's `**Spec:**` line, add a summary of at most 5 lines, as a bullet list under a bold `**Deepened:**` label. Not a `##` section:

```markdown
**Deepened:**
- Date: [Date]; tasks enhanced: [Count]
- [Major improvement 1]
- [Major improvement 2]
- [Important new consideration]
```

### 8. Update Plan File

**Write the enhanced plan:**
- Preserve original filename
- Add `-deepened` suffix if user prefers a new file

## Output Format

Update the plan file in place (or if user requests a separate file, append `-deepened` before the extension, e.g., `2026-01-15-user-auth-deepened.md`).

## Quality Checks

Before finalizing:
- [ ] All original content preserved
- [ ] Research insights clearly marked and attributed, each inside its task
- [ ] No `##`/`###` heading added after the last `### Task`
- [ ] Code examples are syntactically correct
- [ ] Links are valid and relevant
- [ ] No contradictions between sections
- [ ] Enhancement summary accurately reflects changes

## Post-Enhancement Options

After writing the enhanced plan, use the **AskUserQuestion tool** to present these options:

**Question:** "Plan deepened at `[plan_path]`. What would you like to do next?"

**Options:**
1. **View diff** - Show what was added/changed
2. **Start `/workflows:work`** - Begin implementing this enhanced plan
3. **Deepen further** - Run another round of research on specific sections
4. **Revert** - Restore original plan (if backup exists)

Based on selection:
- **View diff** → Run `git diff [plan_path]` or show before/after
- **`/workflows:work`** → Call the /workflows:work command with the plan file path
- **Deepen further** → Ask which tasks need more research, then re-run those agents
- **Revert** → Restore from git or backup

## Example Enhancement

**Before (from /workflows:plan), file `docs/superpowers/plans/2026-05-25-orders-api.md`:**
```markdown
**Spec:** docs/superpowers/specs/2026-05-25-orders-api-design.md

---

### Task 2: Add POST /orders endpoint

- [ ] **Step 1: Write the endpoint with FastAPI and a Pydantic request model**
```

**After (from /deepen-plan):**
```markdown
**Spec:** docs/superpowers/specs/2026-05-25-orders-api-design.md

**Deepened:**
- Date: 2026-05-26; tasks enhanced: 1
- Task 2: use `Depends` for the DB session; validate idempotency key

---

### Task 2: Add POST /orders endpoint

- [ ] **Step 1: Write the endpoint with FastAPI and a Pydantic request model**

#### Research insights

**Best Practices:**
- Declare `response_model` and `status_code=201` explicitly
- Inject the session with `Depends(get_session)`; never create it in the handler

**Edge Cases:**
- Duplicate submissions: require an `Idempotency-Key` header and return the stored response

**References:**
- https://fastapi.tiangolo.com/tutorial/response-model/
```

NEVER CODE! Just research and enhance the plan.
