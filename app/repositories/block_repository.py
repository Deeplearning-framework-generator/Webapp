# from __future__ import annotations

from sqlite3 import IntegrityError
from typing import Annotated
from fastapi import Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.database import get_db
from app.models.block import Block, BlockVersion
from app.repositories.base import BaseRepository
from app.schemas.block import BlockDto
from app.schemas.common.page import PAGE_SIZE
# from app.schemas.block import BlockCreate, BlockFilter

class BlockVersionRepository(BaseRepository[BlockVersion]):
    def __init__(self, db: Annotated[Session, Depends(get_db)]):
        super().__init__(db, BlockVersion)
    
    def get_latest(self, block_id: int) -> BlockVersion | None:
        stmt = (
            select(BlockVersion)
            .where(BlockVersion.block_id == block_id)
            .order_by(BlockVersion.version.desc())
        )
        return self.db.scalars(stmt).first()
    
    def get_latest_version_number(self, block_id: int) -> int:
        current = self.db.scalar(
            select(func.max(BlockVersion.version)).where(BlockVersion.block_id == block_id)
        )
        return current if current is not None else 0
    

class BlockRepository(BaseRepository[Block]):
    def __init__(self, db: Annotated[Session, Depends(get_db)]):
        super().__init__(db, Block)

    def get_latest_version(self, block_id: int) -> BlockVersion | None:
        return (
            self.db.query(BlockVersion)
            .filter_by(block_id=block_id)
            .order_by(BlockVersion.version.desc())
            .first()
        )
    
    def _with_children(self, stmt):
        return stmt.options(selectinload(Block.versions).selectinload(BlockVersion.links))


    def count_block_list(self, filter: BlockDto | None = None) -> int:
        stmt = select(func.count(Block.id)).where(Block.delete_date.is_(None))
        stmt = self._apply_filters(stmt, filter)
        return self.db.scalar(stmt) or 0

    def search_block_list(
        self, filter: BlockDto | None, offset: int = 0, limit: int = PAGE_SIZE
    ) -> list[Block]:
        stmt = select(Block).where(Block.delete_date.is_(None))
        stmt = self._apply_filters(stmt, filter)
        stmt = stmt.order_by(Block.name, Block.id).offset(offset).limit(limit)
        return list(self.db.scalars(stmt))

    def _apply_filters(self, stmt, filter: BlockDto | None):
        if not filter:
            return stmt

        # Category filter (mapped to Block.type)
        # cat = filters.category or filters.kind
        # if cat and cat.upper() != "ALL":
        #     cat_upper = cat.upper()
        #     stmt = stmt.where(
        #         or_(
        #             func.upper(Block.type) == cat_upper,
        #             func.upper(Block.type).like(f"%{cat_upper}%")
        #         )
        #     )

        # # Modality filter
        # if filters.modality and filters.modality.upper() != "ALL":
        #     mod_val = filters.modality.lower()
        #     stmt = stmt.where(
        #         or_(
        #             func.lower(Block.modality) == mod_val,
        #             func.lower(Block.modality).like(f"%{mod_val}%")
        #         )
        #     )

        # Search query
        if filter.name and filter.name.strip():
            query_str = f"%{filter.name.strip().lower()}%"
            stmt = stmt.where(
                func.lower(Block.name).ilike(query_str)
            )

        return stmt
    
    def get_by_name_and_registry(self, name: str, registry_name: str) -> Block | None:
        stmt = (
            select(Block)
            .where(
                Block.registry_name == registry_name,
                Block.name == name,
                Block.delete_date.is_(None),
            )
            .options(selectinload(Block.versions))
        )
        return self.db.scalars(stmt).first()

    def get_with_versions(self, block_id: int) -> Block | None:
        stmt = select(Block).where(Block.id == block_id, Block.delete_date.is_(None))
        return self.db.scalars(self._with_children(stmt)).first()

    def get_by_version_id(self, version_id: int) -> Block | None:
        stmt = (
            select(Block)
            .join(BlockVersion, BlockVersion.block_id == Block.id)
            .where(BlockVersion.id == version_id, Block.delete_date.is_(None))
        )
        return self.db.scalars(self._with_children(stmt)).first()

    def save(self, block: Block) -> Block:
        self.db.add(block)
        self.db.commit()
        return self.get_with_versions(block.id)

    def get_category_counts(self) -> dict[str, int]:
        categories = ["DATA", "LAYER", "MERGE", "LOSS", "CALLBACK"]
        counts: dict[str, int] = {"All": 0}
        for cat in categories:
            counts[cat] = 0

        rows = (
            self.db.query(Block.type, func.count(Block.id))
            .filter(Block.delete_date.is_(None))
            .group_by(Block.type)
            .all()
        )
        total = 0
        for t, cnt in rows:
            if t:
                t_upper = t.upper()
                matched = False
                for cat in categories:
                    if cat in t_upper:
                        counts[cat] += cnt
                        matched = True
                        break
                if not matched:
                    counts["LAYER"] += cnt
                total += cnt
        counts["All"] = total
        return counts