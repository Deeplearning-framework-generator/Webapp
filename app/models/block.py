from __future__ import annotations

from datetime import datetime
from enum import Enum

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from .base import AuditFields, Base

JSONList = JSON().with_variant(JSONB, "postgresql")


class LinkKind(str, Enum):
    EXTENDS = "extends"  # class B(A)
    USES = "uses"        # self.x = A(...)


class Block(Base, AuditFields):
    __tablename__ = "block"
    __table_args__ = (
        Index("uq_block_ident", "registry_name", "name",
            unique=True, postgresql_where=text("delete_date IS NULL")),
        Index("uq_block_user_file", "registry_name",
            unique=True, postgresql_where=text("source = 'user' AND delete_date IS NULL")),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)  # display label
    # identity AND file name: f"{registry_name}.py". Validate as a python identifier in the schema.
    registry_name: Mapped[str] = mapped_column(String(255), nullable=False) # if source == "external", this is the name of the external module, e.g. "torchvision.models.resnet.ResNet"
    # modality: Mapped[str | None] = mapped_column(String(255), nullable=True)  # Image, Audio, Text, All...
    source: Mapped[str] = mapped_column(String(32), nullable=False)  # "external" | "library" | "user"
    # required_methods: Mapped[list | None] = mapped_column(JSONList, default=None)
    # Top of the extends-chain (the Module / Dataset block). NULL means "I am a root".
    # Filled by the save endpoint, never edited by hand.
    root_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("block.id", ondelete="RESTRICT"), nullable=True, index=True
    )

    root: Mapped["Block | None"] = relationship(remote_side="Block.id")
    versions: Mapped[list["BlockVersion"]] = relationship(
        back_populates="block",
        cascade="all, delete-orphan",
        order_by="desc(BlockVersion.version)",
    )


class BlockVersion(Base, AuditFields):
    __tablename__ = "block_version"
    __table_args__ = (UniqueConstraint("block_id", "version", name="uq_block_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    block_id: Mapped[int] = mapped_column(Integer, ForeignKey("block.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    code: Mapped[str | None] = mapped_column(Text, nullable=True)  # NULL for external roots
    params: Mapped[list | None] = mapped_column(JSONList, default=list)
    inputs: Mapped[list | None] = mapped_column(JSONList, default=list)
    outputs: Mapped[list | None] = mapped_column(JSONList, default=list)
    required_methods: Mapped[list | None] = mapped_column(JSONList, default=None)  # become not null when there are method on father
    validated_at: Mapped[datetime | None] = mapped_column(default=None)
    create_date: Mapped[datetime | None] = mapped_column(default=None)
    create_by: Mapped[str | None] = mapped_column(String(255), default=None)

    block: Mapped["Block"] = relationship(back_populates="versions")

    # links where this version is the parent / the child
    links: Mapped[list["BlockLink"]] = relationship(
        back_populates="parent",
        foreign_keys="BlockLink.parent_version_id",
        cascade="all, delete-orphan",
        order_by="BlockLink.position",
    )
    used_by: Mapped[list["BlockLink"]] = relationship(
        back_populates="child",
        foreign_keys="BlockLink.child_version_id",
    )


class BlockLink(Base):
    __tablename__ = "block_link"
    __table_args__ = (
        UniqueConstraint("parent_version_id", "kind", "position", name="uq_block_link_slot"),
        # extends rows have no attribute name, uses rows must have one
        CheckConstraint("(kind = 'extends') = (slot_name IS NULL)", name="ck_block_link_slot_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    parent_version_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("block_version.id", ondelete="CASCADE"), nullable=False
    )
    child_version_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("block_version.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    kind: Mapped[LinkKind] = mapped_column(
        SAEnum(
            LinkKind,
            native_enum=False,
            create_constraint=True,
            length=16,
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
    )
    slot_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    parent: Mapped["BlockVersion"] = relationship(back_populates="links", foreign_keys=[parent_version_id])
    child: Mapped["BlockVersion"] = relationship(back_populates="used_by", foreign_keys=[child_version_id])