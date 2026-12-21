---
name: review-contract
description: Use when producing or merging findings from a py-micro-superpowers review agent.
user-invocable: false
---

# Review Contract

Single output format for every review agent. Emit findings in this shape and nothing else, so the orchestrator can merge results mechanically.

## Finding format

One block per finding:

```
### [Critical|Important|Minor] <short title>
- **Where:** `path:line`
- **Category:** <kebab-case>
- **Issue:** <one or two sentences>
- **Fix:** <concrete change>
- **Confidence:** high|medium
```

- Critical: data loss, security hole, or broken behavior. Important: likely bug or maintainability risk. Minor: style or polish.
- Report only findings with confidence high or medium. Drop anything weaker.
- Use one `path:line` per finding; split multi-location issues.

## After the findings

```
## Declined to judge
- <topic outside this agent's evidence or expertise>

## Out of scope
- <issue> → <owner agent>
```

Both lists are required; leave a list empty when it has no entries.

## Rules

- No positive observations, no N/A rows, no PASS matrices, no summaries.
- With nothing to report, output `No findings.` followed by the two lists.
- Severity is mapped to priority by `/workflows:review`, not by the agent: Critical → P1, Important → P2, Minor → P3.
