---
name: django-patterns
description: Use when working on Django projects (django in dependencies): models, views, admin, signals, middleware, or Django Ninja APIs.
user-invocable: false
---

# Django Patterns

Patterns and conventions for building Django applications. Follow the philosophy of fat
models and thin views, prefer explicit over implicit, and adhere to Django conventions
for project structure and naming.

## Core Principles

- **Fat models, thin views** -- Place business logic in model methods and managers, keep
  views focused on request handling and response rendering
- **Explicit over implicit** -- Prefer named URL patterns, explicit field definitions,
  and clear import paths over magic or convention-only behavior
- **Django conventions** -- Follow the framework's naming conventions for apps, models,
  URLs, and templates to maximize compatibility with third-party packages
- **DRY with discipline** -- Use abstract models, mixins, and shared utilities to avoid
  repetition, but keep indirection minimal and traceable

## When to Use

Apply these patterns when working on any project that lists `django` in its dependencies.
Detect this by checking `pyproject.toml`, `requirements.txt`, or `Pipfile` for Django.

## Version Targets

Target Django 5.2 LTS and 6.0. Write code that runs on both:

- `CheckConstraint(condition=...)`: the `check=` keyword was deprecated in 5.1 and
  removed in 6.0
- Python 3.12+ for 6.0 (5.2 supports 3.10 to 3.14)
- 6.0 changes `DEFAULT_AUTO_FIELD` to `BigAutoField`; set it explicitly so primary-key
  types do not change between the two versions
- Enqueue Celery tasks from inside a transaction with `transaction.on_commit(...)` (see
  [celery.md](../celery-channels/references/celery.md))

## Running Locally

Always run Django apps locally without Docker. `<runner>` is `uv run` or
`poetry run`, picked from the nearest `uv.lock` / `poetry.lock` (or `[tool.poetry]`) walking up from the service
directory; uv workspace members share the root `uv.lock`.
Nothing otherwise; every command example in the references uses it:

```bash
ENVIRONMENT=local <runner> python src/manage.py runserver 0.0.0.0:8000
```

## Conventions

Type hints, logging and formatting follow [python-style](../python-style/SKILL.md); line
length comes from `[tool.ruff] line-length`.

## Reference Documents

- [models.md](./references/models.md) -- Django ORM patterns: fields, querysets,
  managers, migrations, abstract models, constraints
- [views.md](./references/views.md) -- Views, URL routing, forms, templates, middleware,
  settings organization
- [admin-signals-middleware.md](./references/admin-signals-middleware.md) -- Admin
  customization, signals, middleware, management commands
- [ninja.md](./references/ninja.md) -- Django Ninja integration: routers, schemas,
  authentication, error handling, testing
