---
name: fastapi-patterns
description: FastAPI core patterns for routes, dependency injection, async, auth, and OpenAPI. Use when working on projects with fastapi in their dependencies.
model: haiku
---

# FastAPI Patterns

Patterns and conventions for building FastAPI applications. Follow the principle of
explicit dependency injection, leverage async where it matters, and use Pydantic models
as the single source of truth for request/response schemas.

## Core Principles

- **Dependency injection everywhere** -- Inject database sessions, auth, config, and
  shared logic as `Annotated[T, Depends(...)]` (the only dependency style; reuse it through
  type aliases such as `DbSession`) instead of global state or imports
- **Lifespan for startup/shutdown** -- Create and release shared resources in a
  `lifespan` async context manager passed to `FastAPI(lifespan=...)`; the startup/shutdown
  event decorators are deprecated
- **Pure ASGI middleware** -- Write custom middleware as a plain ASGI class, not
  `BaseHTTPMiddleware`
- **404 for missing resources** -- A lookup that finds nothing raises
  `HTTPException(status_code=404)`; never return 200 with `null`
- **Pydantic as contract** -- Define request and response models explicitly with Pydantic;
  avoid raw dicts in route signatures
- **Async when beneficial** -- Use `async def` for I/O-bound routes with async drivers;
  use plain `def` for CPU-bound or sync-only code
- **Router organization** -- Split routes into `APIRouter` modules by domain, compose them
  in the main app with prefixes and tags

## When to Use

Apply these patterns when working on any project that lists `fastapi` in its dependencies.
Detect this by checking `pyproject.toml`, `requirements.txt`, or `Pipfile` for FastAPI.

## Type Hints

Use `| None` instead of `Optional`, and put parameter metadata in `Annotated`:

```python
from typing import Annotated

from fastapi import Query

async def list_items(
    category: Annotated[str | None, Query(description="Filter by category")] = None,
) -> list[ItemResponse]:
    ...
```

## Testing

Test async endpoints with `@pytest.mark.anyio` and
`httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://test")`. See
[async-patterns.md](./references/async-patterns.md) ("Testing Async Code") and the
`pytest-patterns` skill.

## Logging

Use emojis as prefixes in log messages:

```python
logger.info("✅ Request processed for %s", endpoint)
logger.warning("⚠️ Rate limit approaching for client %s", client_id)
logger.error("❌ Failed to connect to database: %s", exc)
```

## Project Structure

```
src/
├── main.py              # App factory, lifespan, router composition
├── config.py            # Settings with pydantic-settings
├── dependencies.py      # Shared dependencies (DB session, current user)
├── routes/
│   ├── __init__.py
│   ├── users.py         # APIRouter for user endpoints
│   └── items.py         # APIRouter for item endpoints
├── models/              # SQLAlchemy or ORM models
├── schemas/             # Pydantic request/response models
├── services/            # Business logic layer
└── middleware/           # Custom middleware
```

## Reference Documents

- [routes-di.md](./references/routes-di.md) -- Routes, dependency injection, middleware,
  error handling, OpenAPI customization, lifespan events
- [async-patterns.md](./references/async-patterns.md) -- Async/await patterns, background
  tasks, WebSockets, streaming, connection pooling, testing
- [auth.md](./references/auth.md) -- Authentication and authorization: OAuth2, JWT, API
  keys, RBAC, scopes, password hashing, CORS for auth
