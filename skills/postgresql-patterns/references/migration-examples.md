# Migration Examples

Worked examples for reviewing Django migrations and Alembic revisions against PostgreSQL:
reversibility, lock impact, zero-downtime changes, backfills, drift, and the deploy runbook
behind a Go/No-Go call. The `migration-reviewer` agent's checklist points here.

Commands use `<runner>`: `uv run` or `poetry run`, picked from the nearest `uv.lock` / `poetry.lock` (or `[tool.poetry]`) walking up from the service
directory; uv workspace members share the root `uv.lock`.
Nothing otherwise.

---

## Reversibility

```python
# Bad: no reverse_code, rollback is impossible
operations = [
    migrations.RunPython(backfill_status),
]

# Good: explicit reverse (or migrations.RunPython.noop when undo needs no work)
operations = [
    migrations.RunPython(backfill_status, reverse_code=clear_status),
]
```

Alembic: `downgrade()` must undo `upgrade()`. A `downgrade()` that only does `pass` needs a
comment saying why the revision is irreversible.

Rollback commands: `<runner> python manage.py migrate <app> <previous_migration>` (Django),
`<runner> alembic downgrade -1` (Alembic).

---

## Lock Impact

### Indexes on live tables

```python
# Bad: plain CREATE INDEX blocks writes for the whole build
migrations.AddIndex(
    model_name="event",
    index=models.Index(fields=["created_at"], name="event_created_idx"),
)
```

```python
# Good (Django): CONCURRENTLY cannot run inside a transaction
from django.contrib.postgres.operations import AddIndexConcurrently

class Migration(migrations.Migration):
    atomic = False

    operations = [
        AddIndexConcurrently(
            model_name="event",
            index=models.Index(fields=["created_at"], name="event_created_idx"),
        ),
    ]
```

```python
# Good (Alembic): autocommit_block commits the surrounding transaction first
def upgrade():
    with op.get_context().autocommit_block():
        op.create_index(
            "event_created_idx", "event", ["created_at"],
            postgresql_concurrently=True,
        )
```

A failed `CREATE INDEX CONCURRENTLY` leaves an `INVALID` index that still costs writes.
Drop it and retry, or `REINDEX INDEX CONCURRENTLY`.

### Constraints without a long lock

Adding a CHECK or foreign key scans the table and locks out updates until commit. Add it
`NOT VALID`, then validate in a later migration; `VALIDATE CONSTRAINT` takes only
`SHARE UPDATE EXCLUSIVE`.

```python
# Django: two separate migrations (same atomic migration = plain AddConstraint)
from django.contrib.postgres.operations import AddConstraintNotValid, ValidateConstraint

# 0051
AddConstraintNotValid(
    model_name="order",
    constraint=models.CheckConstraint(condition=models.Q(total__gte=0), name="order_total_gte_0"),
)
# 0052
ValidateConstraint(model_name="order", name="order_total_gte_0")
```

`CheckConstraint` takes `condition=` from Django 5.1; the older `check=` keyword was removed in 6.0.

`AddConstraintNotValid` covers CHECK constraints only. For a Django foreign key, run the
`ADD CONSTRAINT ... NOT VALID` / `VALIDATE CONSTRAINT` SQL with `RunSQL` inside
`SeparateDatabaseAndState` (state: the `AddField`), or add the field with
`db_constraint=False` first and add the constraint with `RunSQL` later.

```python
# Alembic: raw SQL, one revision each
op.execute("ALTER TABLE orders ADD CONSTRAINT orders_customer_fk "
           "FOREIGN KEY (customer_id) REFERENCES customers (id) NOT VALID")
# next revision
op.execute("ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_fk")
```

### SET NOT NULL on a large table

`SET NOT NULL` scans the whole table under `ACCESS EXCLUSIVE`, unless a valid CHECK
constraint already proves no NULLs exist (then PostgreSQL skips the scan). Four steps:

```sql
-- migration A: instant, no scan
ALTER TABLE orders ADD CONSTRAINT orders_region_not_null CHECK (region IS NOT NULL) NOT VALID;
-- migration B: scans under SHARE UPDATE EXCLUSIVE; reads and writes continue
ALTER TABLE orders VALIDATE CONSTRAINT orders_region_not_null;
-- migration C: the valid CHECK proves no NULLs, so no scan
ALTER TABLE orders ALTER COLUMN region SET NOT NULL;
ALTER TABLE orders DROP CONSTRAINT orders_region_not_null;  -- now redundant
```

Keep the CHECK until `SET NOT NULL` has run: dropping it in the same `ALTER TABLE` brings
the scan back.

PostgreSQL 18+ shortcut, no helper CHECK: `ALTER TABLE orders ADD CONSTRAINT orders_region_not_null NOT NULL region NOT VALID;`,
then `ALTER TABLE orders VALIDATE CONSTRAINT orders_region_not_null;` in a later migration.

### Fail fast instead of queueing

A DDL statement waiting for its lock blocks every query queued behind it. Set a lock
timeout before the DDL so it fails fast and can be retried:

```sql
SET LOCAL lock_timeout = '5s';  -- first statement of a transactional migration
SET lock_timeout = '5s';        -- session level, for non-atomic / autocommit migrations
```

Django: put `migrations.RunSQL("SET LOCAL lock_timeout = '5s'", migrations.RunSQL.noop)`
first in `operations` (PostgreSQL migrations are atomic by default). Alembic: call
`op.execute("SET LOCAL lock_timeout = '5s'")` at the top of `upgrade()`; inside
`autocommit_block()` use the session-level `SET`, which persists on the connection: end the
block with `op.execute("RESET lock_timeout")`.

### Column defaults

`ADD COLUMN ... DEFAULT <constant>` stores the default in metadata: no rewrite. A volatile
default (e.g. `clock_timestamp()`) updates every row. Changing a column type usually
rewrites the table under `ACCESS EXCLUSIVE`.

---

## Schema vs Data Separation

```python
# Bad: schema and data in one migration
operations = [
    migrations.AddField(model_name="order", name="status_v2", ...),
    migrations.RunPython(backfill_status_v2),
]
```

Good: 0042 adds the field, 0043 backfills, 0044 removes the old field.

---

## Zero-Downtime Required Field (Expand / Contract)

Each step is its own deploy.

```python
# 1. Expand: add nullable column; new code writes it
migrations.AddField(
    model_name="order", name="region",
    field=models.CharField(max_length=50, null=True),
)

# 2. Backfill existing rows (batched, idempotent; see below)
migrations.RunPython(backfill_region, reverse_code=migrations.RunPython.noop)

# 3. Contract: enforce once every row is populated and all running code writes it
migrations.AlterField(
    model_name="order", name="region",
    field=models.CharField(max_length=50),
)
```

On a large table, do step 3 with the CHECK / `SET NOT NULL` sequence above. In Django that
means `RunSQL` inside `SeparateDatabaseAndState` (state: the `AlterField`), because a plain
`AlterField` emits `SET NOT NULL` directly.
Alembic: `op.add_column(..., nullable=True)` → backfill revision →
`op.alter_column(..., nullable=False)`.

Renames follow the same shape: add new column, dual-write, backfill, switch reads, drop the
old column in a later release. A bare `RenameField` / `alter_column(new_column_name=...)`
breaks the previous app version still running during the deploy.

---

## Backfills

```python
# Bad: loads the table into memory, one UPDATE per row
def backfill_status(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    for order in Order.objects.all():
        order.status = compute_status(order)
        order.save()
```

```python
# Good: historical model, batched, idempotent (filters on the not-yet-migrated state)
def backfill_status(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    pending = Order.objects.filter(status__isnull=True)
    while True:
        ids = list(pending.values_list("id", flat=True)[:1000])
        if not ids:
            break
        Order.objects.filter(id__in=ids).update(status="pending")
```

For very large tables, run the backfill as a management command or job outside the
migration, so it can be throttled, resumed, and monitored.

---

## Verification SQL

```sql
-- Baseline before deploy (save the output)
SELECT status, COUNT(*) FROM orders GROUP BY status;

-- Mapping check: each legacy value maps to exactly one new value
SELECT legacy_column, new_column, COUNT(*)
FROM orders GROUP BY legacy_column, new_column ORDER BY legacy_column;

-- Backfill complete
SELECT COUNT(*) FROM orders WHERE new_column IS NULL AND legacy_column IS NOT NULL;  -- expect 0

-- Dual-write working after deploy
SELECT COUNT(*) FROM orders
WHERE new_column IS NULL AND created_at > NOW() - INTERVAL '1 hour';               -- expect 0

-- Swapped mappings
SELECT DISTINCT legacy_column FROM orders WHERE new_column = '<expected_value>';
```

---

## Drift Detection

```bash
# Migration files changed in the PR (new files only: add --diff-filter=A)
git diff main --name-only -- '*/migrations/*.py'
git diff main --name-only -- 'alembic/versions/*.py'

# Chain checks; <runner>: uv run | poetry run | none, from the nearest uv.lock / poetry.lock (or [tool.poetry]) walking up from the service dir
<runner> python manage.py showmigrations --plan
<runner> alembic heads      # expect one head
<runner> alembic history
```

A Django merge migration that pulls in another branch's parent is drift:

```python
dependencies = [
    ("users", "0045_add_api_keys"),  # from another branch
    ("users", "0044_add_category"),  # the PR's real parent
]
```

Fix: `git rm` the unrelated file (it is new on the branch, so checking it out from main does
not remove it), then regenerate the PR's own migration with
`<runner> python manage.py makemigrations <app> --name <name>` or
`<runner> alembic revision --autogenerate -m "<message>"`.

---

## Deploy Runbook (behind a Go/No-Go)

| Step | Command | Runtime | Batching | Rollback |
|------|---------|---------|----------|----------|
| 1. Add column | `<runner> python manage.py migrate` | < 1 min | n/a | Drop column |
| 2. Backfill | `<runner> python manage.py backfill_region` | ~10 min | 1000 rows | Re-run is safe; restore from snapshot if wrong |
| 3. Enable feature | Set flag | instant | n/a | Disable flag |

- **Invariants:** state what must stay true (row counts per status unchanged, no row NULL in
  both old and new columns, foreign keys valid).
- **Pre-deploy:** run the baseline SQL, record expected values; any deviation stops the deploy.
- **Post-deploy (first minutes):** run the verification SQL, compare with the baseline, check
  error rates.
- **Rollback:** say which applies: dual-write kept the legacy column, snapshot taken, code-only
  revert with manual data fix, or irreversible (with the reason it is acceptable).
- **Monitoring (first day):** alert on error rate and on the invariant queries returning
  non-zero.

---

## Multi-Service Deploy Order

When a schema change is shared by several services, deploy in three phases:

1. **Expand:** the service that owns the schema adds the new column/table/endpoint, keeping
   the old one working.
2. **Consumers:** deploy every service that reads or writes the new shape.
3. **Contract:** once no running version uses the old shape, remove it.

Example `Deploy order:` line for `orders` owning a table read by `billing` and `reporting`:

```
Deploy order: orders (expand) → billing, reporting → orders (contract, next release)
```
