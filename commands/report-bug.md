---
name: report-bug
description: Report a bug in the py-micro-superpowers plugin
argument-hint: "[optional: brief description of the bug]"
disable-model-invocation: true
---

# Report a py-micro-superpowers Bug

Report bugs encountered while using the py-micro-superpowers plugin. This command gathers structured information and creates a GitHub issue for the maintainer.

## Step 1: Gather Bug Information

Take what `$ARGUMENTS` and this conversation already show, then ask the user, in one message, only for what is missing:

- the component (agent, command, skill, MCP server or installation) and its name
- what happened, and what should have happened
- the steps to reproduce it
- any error output

## Step 2: Collect Environment Information

Automatically gather:
```bash
# Get plugin version
cat "${CLAUDE_CONFIG_DIR:-$HOME/.claude}"/plugins/installed_plugins.json 2>/dev/null | grep -A5 "py-micro-superpowers" | head -10 || echo "Plugin info not found"

# Get Claude Code version
claude --version 2>/dev/null || echo "Claude CLI version unknown"

# Get OS info
uname -srm
```

## Step 3: Format the Bug Report

Create a well-structured bug report with:

```markdown
## Bug Description

**Component:** [Type] - [Name]
**Summary:** [Brief description from argument or collected info]

## Environment

- **Plugin Version:** [from installed_plugins.json]
- **Claude Code Version:** [from claude --version]
- **OS:** [from uname]

## What Happened

[Actual behavior description]

## Expected Behavior

[Expected behavior description]

## Steps to Reproduce

1. [Step 1]
2. [Step 2]
3. [Step 3]

## Error Messages

```
[Any error output]
```

## Additional Context

[Any other relevant information]

---
*Reported via `/report-bug` command*
```

## Step 4: Create GitHub Issue

The issue is public. Replace project code, credentials, host names and private paths in the error output with placeholders, show the user the final title and body, and create the issue only after they approve it:

```bash
gh issue create \
  --repo weorbitant/py-micro-superpowers \
  --title "[py-micro-superpowers] Bug: [Brief description]" \
  --body "[Formatted bug report from Step 3]" \
  --label "bug"
```

**Note:** If labels don't exist, create without labels:
```bash
gh issue create \
  --repo weorbitant/py-micro-superpowers \
  --title "[py-micro-superpowers] Bug: [Brief description]" \
  --body "[Formatted bug report]"
```

## Step 5: Confirm Submission

Give the user the issue URL.

## Error Handling

- If `gh` CLI is not authenticated: Prompt user to run `gh auth login` first
- If issue creation fails: Display the formatted report so user can manually create the issue
- If required information is missing: Re-prompt for that specific field
