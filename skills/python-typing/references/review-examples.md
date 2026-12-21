# Typing Review Examples

FAIL/PASS pairs for the semantic typing and Pydantic checks that `python-quality-reviewer` runs. Mechanical issues (legacy `typing` aliases, import order, formatting) are ruff's job and are not covered here.

## Function Annotation Completeness

```python
# FAIL
def process_data(items, config=None):
    return items

def get_user(user_id):
    ...

# PASS
def process_data(items: list[str], config: dict[str, int] | None = None) -> list[str]:
    return items

def get_user(user_id: int) -> User | None:
    ...
```

## Pydantic v2 Model Design

```python
# FAIL
class UserRequest(BaseModel):
    class Config:
        orm_mode = True

    name: str
    tags: list = []                           # mutable default, untyped list

    @validator("name")
    def validate_name(cls, v):
        return v.strip()

# PASS
class UserRequest(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str = Field(min_length=1, max_length=100)
    tags: list[str] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return v.strip()
```

## Protocol Instead of an Abstract-Only ABC

```python
# FAIL -- forces inheritance coupling
from abc import ABC, abstractmethod

class Serializer(ABC):
    @abstractmethod
    def serialize(self, data: dict[str, Any]) -> str:
        ...

# PASS -- structural subtyping, no inheritance required
from typing import Protocol

class Serializer(Protocol):
    def serialize(self, data: dict[str, Any]) -> str: ...
```

## Generic Type Correctness

```python
# FAIL -- TypeVar name doesn't match string
UserType = TypeVar("T")

# PASS
UserT = TypeVar("UserT", bound=BaseModel)

def find_model(model_cls: type[UserT], pk: int) -> UserT | None:
    ...
```

## TypedDict for Known Dictionary Shapes

```python
# FAIL -- opaque dictionary type
def get_stats() -> dict[str, Any]:
    return {"total": 100, "active": 42, "rate": 0.42}

# PASS -- explicit shape
class Stats(TypedDict):
    total: int
    active: int
    rate: float

def get_stats() -> Stats:
    return {"total": 100, "active": 42, "rate": 0.42}
```

## TYPE_CHECKING Guard

```python
from __future__ import annotations
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from myapp.models import User
    from myapp.services import PaymentService

def process_payment(user: User, service: PaymentService) -> bool:
    ...
```

## Replacing `Any`

```python
# FAIL
def transform(data: Any) -> Any:
    ...

# PASS -- use TypeVar when input/output types are related
T = TypeVar("T")

def transform(data: T) -> T:
    ...

# PASS -- use Protocol when behavior matters
def transform(data: Serializable) -> str:
    ...
```
