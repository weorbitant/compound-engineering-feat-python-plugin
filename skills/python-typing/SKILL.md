---
name: python-typing
description: Apply modern Python 3.12+ type annotations and Pydantic v2 patterns. Use when writing type-safe Python code, designing data models, adding type hints to existing code, or integrating Pydantic with frameworks like FastAPI or Django Ninja.
model: haiku
---

# Python Typing

Typing guidance for Python 3.12–3.14. This skill covers the full type annotation system and
Pydantic v2 model patterns used across Python projects.

## Core Principles

- Always annotate function parameters and return types
- Use built-in generic syntax: `list[str]`, `dict[str, int]`, `tuple[str, ...]`
- Use `X | None` instead of `Optional[X]`
- Use `X | Y` instead of `Union[X, Y]`
- Declare generics with PEP 695 type parameters (`def f[T](x: T)`, `class Box[T]:`,
  `type Alias = ...`); `TypeVar`/`Generic` is the legacy form for code that must run on < 3.12
- Prefer `Protocol` over abstract base classes for structural subtyping
- Use `TYPE_CHECKING` guards to break circular imports, but not for Pydantic field types
  (Pydantic resolves them at runtime) unless a module that imports both models calls
  `model_rebuild()` (the documented fix for cyclic model imports)

## Basic Type Annotations

### Function Signatures

```python
def process_items(items: list[str], limit: int = 10) -> dict[str, int]:
    return {item: len(item) for item in items[:limit]}

def find_user(user_id: int) -> User | None:
    return db.get(user_id)

async def fetch_data(url: str, *, timeout: float = 30.0) -> bytes:
    ...
```

### Variables and Constants

```python
from typing import Final

MAX_RETRIES: Final = 3
active_connections: set[str] = set()
registry: dict[str, type] = {}
```

## Generics (PEP 695 Type Parameters)

```python
def first[T](items: list[T]) -> T | None:
    return items[0] if items else None

def get_by_key[K: str, V](mapping: dict[K, V], key: K, default: V) -> V:
    return mapping.get(key, default)

class Box[T]:
    def __init__(self, item: T) -> None:
        self.item = item

type UserId = int
type Pair[T] = tuple[T, T]
```

Variance is inferred for parameters declared this way. The legacy equivalent,
`T = TypeVar("T")` with `class Box(Generic[T])`, belongs only in code that must also run on
Python < 3.12. Python 3.13 adds type parameter defaults (`class Page[T = dict[str, object]]:`).

## Annotations at Runtime (3.12–3.14)

- 3.12/3.13 evaluate annotations eagerly: quote forward references and `TYPE_CHECKING`-only names,
  or use `from __future__ import annotations`.
- 3.14 defers evaluation (PEP 649/749): no quotes needed. Introspect with
  `annotationlib.get_annotations(obj, format=annotationlib.Format.FORWARDREF)`; the default
  `VALUE` format raises `NameError` for names that only exist under `TYPE_CHECKING`.
- `from __future__ import annotations` works with Pydantic in most cases, but leaves models
  incomplete when a field type is imported only under `TYPE_CHECKING` or is a function-local type
  defined after the model. See the future-import section of
  [pydantic-patterns.md](./references/pydantic-patterns.md) before adding it to a module with
  Pydantic models. On 3.14 the future import is deprecated (removal not before 2029).

## Protocols (Structural Subtyping)

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class Renderable(Protocol):
    def render(self) -> str: ...

class Widget:
    def render(self) -> str:
        return "<widget />"

def display(item: Renderable) -> None:
    print(item.render())

# Widget satisfies Renderable without inheriting from it
display(Widget())
```

## Pydantic v2 Models

Pydantic v2 provides runtime validation with full type safety. Core patterns:

```python
from pydantic import BaseModel, Field, field_validator

class CreateUserRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str
    age: int | None = None

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        if "@" not in v:
            raise ValueError("invalid email address")
        return v.lower()
```

### Serialization

```python
user = CreateUserRequest(name="Alice", email="Alice@Example.com")
user.model_dump()             # -> {"name": "Alice", "email": "alice@example.com", "age": None}
user.model_dump(exclude_none=True)  # -> {"name": "Alice", "email": "alice@example.com"}
user.model_dump_json()        # -> JSON string
```

## Reference Materials

For comprehensive coverage of each topic area, consult:

- [type-hints.md](./references/type-hints.md) -- Full reference on Python type annotations,
  including PEP 695 generics, Protocol, TypedDict, Literal, Annotated, overload, TYPE_CHECKING, and mypy
  configuration
- [pydantic-patterns.md](./references/pydantic-patterns.md) -- Complete Pydantic v2 patterns
  including validators, custom types, BaseSettings, discriminated unions, generic models, and
  framework integration
- [review-examples.md](./references/review-examples.md) -- FAIL/PASS pairs for semantic typing
  and Pydantic review checks (annotation completeness, Protocols, generics, TypedDict, `Any`)

## When to Consult References

- **Adding types to an untyped codebase**: Read [type-hints.md](./references/type-hints.md) for
  the full syntax reference and mypy configuration
- **Designing API request/response models**: Read
  [pydantic-patterns.md](./references/pydantic-patterns.md) for validation, serialization, and
  framework integration
- **Working with generics or Protocols**: Read the Generics and Protocol sections in
  [type-hints.md](./references/type-hints.md)
- **Configuring application settings**: Read the BaseSettings section in
  [pydantic-patterns.md](./references/pydantic-patterns.md)
- **Handling polymorphic data**: Read discriminated unions in
  [pydantic-patterns.md](./references/pydantic-patterns.md)
