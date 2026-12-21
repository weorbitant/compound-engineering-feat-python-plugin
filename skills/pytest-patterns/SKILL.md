---
name: pytest-patterns
description: Pytest patterns for fixtures, parametrize, mocking, async testing, and factory_boy. Use when writing or reviewing Python tests, setting up test infrastructure, or debugging test failures.
model: haiku
---

# Pytest Patterns

Patterns and conventions for writing Python tests with pytest. Follow the principle of plain
test functions over class-based tests, leverage fixtures for setup and teardown, and prefer
integration tests over excessive mocking.

## Core Rules

- **Plain test functions** -- Never use `TestCase` classes. Write standalone `test_` functions
- **Fixtures for setup** -- Use fixtures for all test setup; shared fixtures go in `conftest.py`
- **Run through the project's runner** -- `<runner>` is `uv run` if `uv.lock` exists,
  `poetry run` if `poetry.lock` exists or `pyproject.toml` has `[tool.poetry]`, and nothing
  otherwise: `<runner> pytest`
- **`| None` over `Optional`** -- Use modern union syntax in all test code
- **Line length from `[tool.ruff] line-length`** -- Test files follow the project's limit
- **No docstrings unless necessary** -- Test function names should be self-explanatory

## Running Tests

```bash
# Run all tests
<runner> pytest

# Run with verbose output
<runner> pytest -v

# Run a specific file
<runner> pytest tests/test_orders.py

# Run a specific test
<runner> pytest tests/test_orders.py::test_create_order_with_valid_data

# Run tests matching a keyword
<runner> pytest -k "order and not cancel"

# Run with coverage
<runner> pytest --cov=src --cov-report=term-missing
```

## Key Patterns Overview

### Fixtures

Fixtures provide reusable test setup with automatic cleanup. Define fixtures in `conftest.py`
for sharing across test modules. Use fixture scopes (`function`, `module`, `session`) to control
lifecycle. Fixture factories return callables for parameterized object creation.

### Parametrize

`@pytest.mark.parametrize` runs the same test with different inputs. Combine multiple parameter
sets, use `indirect` to pass parameters through fixtures, and use `pytest.param` with `id` for
readable test IDs.

### Mocking

Use `pytest-mock`'s `mocker` fixture over raw `unittest.mock.patch`. Patch at the import site,
not the definition site. Prefer `spec=True` for type-safe mocks. Use `side_effect` for
conditional returns or exceptions.

### Async Testing

- **FastAPI / Starlette apps** -- Use AnyIO's pytest plugin: `@pytest.mark.anyio` with an
  `anyio_backend` fixture returning `"asyncio"`, and
  `httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://test")`. If
  `pytest-asyncio` is also installed, keep it in strict mode (its default).
- **Other asyncio code** -- Use `pytest-asyncio` 1.x. `asyncio_mode = "auto"` avoids marking
  every test; set `asyncio_default_fixture_loop_scope` explicitly. The `event_loop` fixture
  was removed in 1.0: use `loop_scope=` on `@pytest.mark.asyncio` /
  `@pytest_asyncio.fixture` instead.

### Factory Boy

Use `factory_boy` with `DjangoModelFactory` for test data generation. Define `SubFactory` for
related models, `LazyAttribute` for computed fields, and `Trait` for common variations.

## Reference Documents

- [fixtures-parametrize.md](./references/fixtures-parametrize.md) -- Fixture scopes, factories,
  conftest hierarchy, parametrize patterns, factory_boy, monkeypatch, markers, and configuration
- [mocking.md](./references/mocking.md) -- unittest.mock, pytest-mock, patching strategies,
  spec-based mocks, external API mocking, Django/FastAPI test clients
- [async-testing.md](./references/async-testing.md) -- pytest-asyncio, async fixtures, FastAPI
  async testing with anyio, Celery task testing, WebSocket testing, loop scopes and factories

## When to Consult References

- **Setting up test fixtures**: Read
  [fixtures-parametrize.md](./references/fixtures-parametrize.md) for scope management, conftest
  hierarchy, and fixture factories
- **Writing parametrized tests**: Read
  [fixtures-parametrize.md](./references/fixtures-parametrize.md) for single/multiple params,
  indirect parametrize, and factory_boy
- **Mocking dependencies**: Read [mocking.md](./references/mocking.md) for patch targets,
  mock types, and framework-specific test clients
- **Testing async code**: Read [async-testing.md](./references/async-testing.md) for
  pytest-asyncio setup, async fixtures, and framework integration
- **Testing external APIs**: Read [mocking.md](./references/mocking.md) for responses library,
  httpx mock, and when to prefer integration tests
