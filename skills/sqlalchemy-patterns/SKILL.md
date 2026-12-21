---
name: sqlalchemy-patterns
description: SQLAlchemy 2.x patterns (declarative models, sessions, async, repositories) with Alembic migration management, usable with or without FastAPI. Use when working on projects with sqlalchemy in their dependencies.
model: haiku
---

# SQLAlchemy Patterns

Patterns for SQLAlchemy 2.x (sync or async) and Alembic migrations in any Python service.
Covers session management, repository pattern, relationship loading, transaction handling,
and zero-downtime migration strategies. For the FastAPI request-scoped session dependency,
see [fastapi-patterns](../fastapi-patterns/SKILL.md) (its `get_db` dependency in
[async-patterns.md](../fastapi-patterns/references/async-patterns.md)).

## Core Principles

- **Async where the stack is async** -- Use `create_async_engine` and `async_sessionmaker` for non-blocking I/O; plain `create_engine` and `sessionmaker` work for sync services
- **Short-lived sessions** -- One session per unit of work (a request, a task, a CLI command); never share a session across concurrent tasks
- **Repository pattern** -- Encapsulate query logic in repository classes, keep callers thin
- **Type-safe queries** -- Use SQLAlchemy 2.0 `select()` style instead of legacy `Query` API
- **Small migrations** -- Each Alembic revision should make one logical change

## When to Use

- Project has `sqlalchemy` in its dependencies (check `pyproject.toml` or `requirements.txt`)
- Building or modifying database models, queries, or migrations
- Setting up async or sync database connectivity in any service (FastAPI, Celery workers, scripts)
- Designing repository or service layers for data access
- Creating or reviewing Alembic migration scripts

## Quick Start

### Declarative Model

```python
from datetime import datetime

from sqlalchemy import String, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
```

### Async Engine and Session

```python
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

engine = create_async_engine(
    "postgresql+asyncpg://user:pass@localhost/dbname",
    pool_size=20,
    max_overflow=10,
    pool_recycle=3600,
)

async_session_factory = async_sessionmaker(engine, expire_on_commit=False)
```

Sync services use `create_engine(...)` and `SessionFactory = sessionmaker(engine)` the same
way; see [sqlalchemy.md](./references/sqlalchemy.md) ("Engine and Session").

### Session per Unit of Work

```python
from sqlalchemy import select


async def get_user(user_id: int) -> User | None:
    async with async_session_factory() as session:
        result = await session.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()


def get_user_sync(user_id: int) -> User | None:  # sync service, Celery task, script
    with SessionFactory() as session:
        return session.get(User, user_id)


async def create_user(email: str, name: str) -> None:
    async with async_session_factory() as session:
        async with session.begin():  # commits on success, rolls back on error
            session.add(User(email=email, name=name))
```

In FastAPI, the session is injected per request through an `Annotated[AsyncSession, Depends(get_db)]`
dependency; that wiring lives in [fastapi-patterns](../fastapi-patterns/SKILL.md).

## Type Hints

Use `| None` instead of `Optional` for all type annotations:

```python
def find_by_email(self, email: str) -> User | None:
    ...

async def list_users(
    self, limit: int = 20, offset: int = 0
) -> list[User]:
    ...
```

## Logging

Use emojis as prefixes in log messages:

```python
logger.info("✅ User %s created successfully", user.id)
logger.warning("⚠️ Slow query detected: %dms for %s", duration_ms, query_name)
logger.error("❌ Database connection failed: %s", exc)
```

## Reference Documents

- [sqlalchemy.md](./references/sqlalchemy.md) -- SQLAlchemy 2.x patterns, sync and async:
  declarative models, engine and session per unit of work, `select()` query patterns,
  relationship loading, repository pattern, transactions, connection pooling, and a
  separate FastAPI integration section
- [alembic.md](./references/alembic.md) -- Alembic migration management: async setup,
  autogeneration, data migrations, branching, CI/CD integration, and zero-downtime strategies

## Decision Guide

| Scenario | Approach |
|----------|----------|
| Simple CRUD operation | Session per unit of work + inline query (FastAPI: injected session dependency) |
| Complex query logic | Repository class method |
| Multiple writes in one request | Explicit transaction block |
| Eager load related data | `selectinload` for collections, `joinedload` for scalars |
| Add a column | Alembic migration with `op.add_column` |
| Rename a column safely | Three-step: add new, backfill, drop old |
| Bulk insert thousands of rows | `session.execute(insert(Model), list_of_dicts)` |
| Read-only reporting queries | Separate read replica engine |
