---
name: triage
description: Triage and categorize findings for the CLI todo system
argument-hint: "[findings list or source type]"
disable-model-invocation: true
model: haiku
---

# Triage

Go through the pending todos in `todos/` (or the findings given in `$ARGUMENTS` or the conversation) one at a time, and let the user decide which become approved work. Triage only decides: `/resolve-todos` makes the fixes, so change nothing outside `todos/`.

File names, frontmatter, statuses and the template are defined in `${CLAUDE_PLUGIN_ROOT}/skills/file-todos/SKILL.md`; read it before writing a file.

## For each item

Present it in this format, then wait for the answer:

```
---
Issue #5 (3 of 10): Missing transaction boundaries in OAuth callback

Severity: 🔴 P1 (Critical) | 🟡 P2 (Important) | 🔵 P3 (Nice-to-have)
Category: Data integrity
Location: src/accounts/views.py:13-50

Problem:
The callback updates the user, then creates the account, with no transaction. If the second write fails, the user has a new email and no account, and the next login fails.

Proposed solution:
Wrap the writes in `with transaction.atomic():`.

Effort: Small

1. yes - approve
2. next - skip
3. custom - modify first
```

- **yes**
  - The todo file exists: rename it from `{id}-pending-{priority}-{desc}.md` to `{id}-ready-{priority}-{desc}.md`, set `status: ready`, fill in "Recommended Action", and add a Work Log entry for the approval.
  - No file yet: create `{next_id}-ready-{priority}-{desc}.md` from the template with the finding's details.
  - Confirm with the new file name.
- **next:** leave the file as it is and go on.
- **custom:** ask what to change, apply it, and present the item again.

## When all items are done

List the approved todos (file name and title) and the skipped ones, then offer:

1. Run `/resolve-todos` on the approved todos
2. Commit the todos
3. Stop here
