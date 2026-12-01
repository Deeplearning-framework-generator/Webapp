from __future__ import annotations

from dataclasses import dataclass, dataclass, field
from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field

from app.schemas.common.base import AuditFields, ORMModel


class Param(BaseModel):
    name: str
    type: str = ""
    default: str = ""
    
class BlockPortDto(ORMModel):
    name: str
    shape: str | None = None
    dtype: str | None = None
        
class BlockLinkDto(ORMModel):
    kind: Literal["extends", "uses"] | None = None
    slot_name: str | None = None
    position: int | None = None
    child_version_id: int | None = None


class BlockVersionDto(ORMModel):
    id: int | None = None
    block_id: int | None = None
    version: int | None = None
    code: str | None = None
    params: list[Param] | None = None
    inputs: list[BlockPortDto] | None = None
    outputs: list[BlockPortDto] | None = None
    validated_at: datetime | None = None
    links: list[BlockLinkDto] | None = None


class BlockDto(ORMModel, AuditFields):
    id: int | None = None
    name: str | None = Field(default=None, pattern=r"^[A-Za-z_][A-Za-z0-9_]*$")
    registry_name: str | None = Field(default=None, pattern=r"^[A-Za-z_][A-Za-z0-9_.]*$")
    source: Literal["external", "library", "user"] | None = None
    root_id: int | None = None
    versions: list[BlockVersionDto] | None = None


# class BlockFilter(BaseModel):
#     q: str | None = None
#     category: str | None = None
#     kind: str | None = None  # alias for category
#     modality: str | None = None
#     sort: Literal["name", "newest", "default"] = "default"
#     all: bool = False

