---
name: review-contract
description: Use when producing or merging findings from a py-micro-superpowers review agent.
user-invocable: false
---

# Review Contract

Single output format for every review agent. Emit findings in this shape plus the two lists below, so the orchestrator can merge results mechanically.

## Finding format

One block per finding:

```
### [Critical|Important|Minor] <short title>
- **Where:** `path:line`
- **Category:** <one value from the list below>
- **Issue:** <one or two sentences>
- **Fix:** <concrete change>
- **Confidence:** high|medium|low
```

- Critical: data loss, security hole, or broken behavior. Important: likely bug or maintainability risk. Minor: style or polish.
- Report every issue you find in your area, whatever its severity, and mark how sure you are: high = confirmed in the code; medium = likely, with an assumption stated in `Issue`; low = suspected, with what would settle it stated in `Issue`. `/workflows:review` checks and filters the low ones, so a real problem you drop is lost.
- Category values: correctness, security, data-integrity, migration, performance, n-plus-one, concurrency, async, error-handling, typing, testing, api-contract, architecture, simplicity, style, docs, other. Pick from this list only; use `other` if nothing fits.
- The merge key is `Where` + `Category`.
- Use one `path:line` per finding; split independent issues. When one issue spans several locations, list the primary location first in `Where:` (extra locations go in `Issue`).

## After the findings

```
## Declined to judge
- <topic outside this agent's evidence or expertise>

## Out of scope
- <issue> → <owner agent>
```

Name the owner by its bare roster name (e.g. `postgresql-reviewer`), except mechanical style, which is owned by `ruff` (not an agent). Ownership table:

| Topic | Owner |
|---|---|
| Migrations (safety, backfills, schema drift, deploy order) | `migration-reviewer` |
| N+1 queries and indexes | `postgresql-reviewer` |
| Secrets and settings | `security-sentinel` |
| Mechanical style (formatting, import order, lint) | `ruff` |

Both headings are always present. Write `- None` under a list with no entries; no other empty form.

An agent may append further sections after these two lists only when its own definition names them (e.g. `migration-reviewer`'s `## Go/No-Go`); they are not findings.

## Rules

- No positive observations, no N/A rows, no PASS matrices, no summaries.
- With nothing to report, output `No findings.` followed by the two lists.
- Severity is mapped to priority by `/workflows:review`, not by the agent: Critical → P1, Important → P2, Minor → P3.
