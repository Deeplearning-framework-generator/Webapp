from __future__ import annotations

import ast
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, HTTPException

from app.models.block import Block, BlockLink, BlockVersion, LinkKind
from app.repositories.block_repository import BlockRepository, BlockVersionRepository
from app.schemas.block import BlockDto
from app.schemas.common.page import PageParams, PageWrapper

USER_FILE_NAME = re.compile(r"^[a-z_][a-z0-9_]*$")


@dataclass
class BlockValidation:
    errors: list[str] = field(default_factory=list)
    root_id: int | None = None
    base_version_id: int | None = None   # the exact version we pin to
    pending: list[str] = field(default_factory=list)
    params: list[dict] = field(default_factory=list)


class BlockService:
    def __init__(
        self,
        block_repo: Annotated[BlockRepository, Depends(BlockRepository)],
        version_repo: Annotated[BlockVersionRepository, Depends(BlockVersionRepository)],
    ):
        self.block_repo = block_repo
        self.version_repo = version_repo

    # ───────────── read ─────────────

    def get_block_list(self, block_filter: BlockDto, page_params: PageParams) -> PageWrapper[BlockDto]:
        count = self.block_repo.count_block_list(block_filter)
        dtos: list[BlockDto] = []
        if count > 0:
            blocks = self.block_repo.search_block_list(block_filter, page_params.offset)
            dtos = [BlockDto.model_validate(b) for b in blocks]
        return PageWrapper.create(params=page_params, data=dtos, total=count)

    def get_block(self, block_id: int) -> BlockDto:
        block = self.block_repo.get_with_versions(block_id)
        if not block:
            raise HTTPException(404, "Block not found")
        return BlockDto.model_validate(block)

    def _get_import_map(self, tree: ast.Module) -> dict[str, str]:
        out: dict[str, str] = {}
        for node in tree.body:
            if isinstance(node, ast.Import):
                for a in node.names:
                    if a.asname:
                        out[a.asname] = a.name
                    else:
                        top = a.name.split(".")[0]
                        out[top] = top
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                for a in node.names:
                    out[a.asname or a.name] = f"{node.module}.{a.name}"
        return out

    def _find_class(self, tree: ast.Module, class_name: str) -> ast.ClassDef | None:
        found = [n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == class_name]
        return found[0] if len(found) == 1 else None

    def _method_names(self, cls: ast.ClassDef) -> set[str]:
        return {n.name for n in cls.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}

    def _dotted(self, expr: ast.expr) -> str | None:
        if isinstance(expr, ast.Name):
            return expr.id
        if isinstance(expr, ast.Attribute):
            left = self._dotted(expr.value)
            return f"{left}.{expr.attr}" if left else None
        return None

    def _abstract_methods(self, cls: ast.ClassDef) -> set[str]:
        out: set[str] = set()
        for n in cls.body:
            if not isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            decorated = any(
                (isinstance(d, ast.Name) and d.id == "abstractmethod")
                or (isinstance(d, ast.Attribute) and d.attr == "abstractmethod")
                for d in n.decorator_list
            )
            raises = (
                len(n.body) == 1
                and isinstance(n.body[0], ast.Raise)
                and "NotImplementedError" in ast.unparse(n.body[0])
            )
            if decorated or raises:
                out.add(n.name)
        return out

    def _resolve_base(self, tree: ast.Module, cls: ast.ClassDef) -> tuple[str, str, str]:
        if len(cls.bases) != 1:
            raise ValueError(f"Class '{cls.name}' must have exactly one base class.")
        path = self._dotted(cls.bases[0])
        if not path:
            raise ValueError(f"Class '{cls.name}' has an invalid base class expression.")
        first, _, rest = path.partition(".")
        imports = self._get_import_map(tree)
        if first not in imports:
            raise ValueError(f"Base class '{path}' is not imported in the code.")
        full = imports[first] + (f".{rest}" if rest else "")
        registry_name, _, class_name = full.rpartition(".")
        if not registry_name:
            raise ValueError(f"Base class '{path}' does not have a valid registry name.")
        return registry_name, class_name, first

    def _derive_params(self, cls: ast.ClassDef) -> list[dict]:
        init = next(
            (n for n in cls.body if isinstance(n, ast.FunctionDef) and n.name == "__init__"),
            None,
        )
        if not init:
            return []
        a = init.args
        positional = a.posonlyargs + a.args
        defaults = [None] * (len(positional) - len(a.defaults)) + list(a.defaults)
        pairs = list(zip(positional, defaults)) + list(zip(a.kwonlyargs, a.kw_defaults))
        return [
            {
                "name": arg.arg,
                "type": ast.unparse(arg.annotation) if arg.annotation else "",
                "default": ast.unparse(d) if d is not None else "",
            }
            for arg, d in pairs
            if arg.arg != "self"
        ]


    def _would_loop(self, block_id: int, base: Block) -> bool:
        """Edit only: does the new base's extends-chain lead back to this block?"""
        seen: set[int] = set()
        current: Block | None = base
        while current and current.id not in seen:
            if current.id == block_id:
                return True
            seen.add(current.id)
            v = current.versions[0] if current.versions else None
            link = next((l for l in (v.links if v else []) if l.kind == LinkKind.EXTENDS), None)
            if not link:
                return False
            current = self.block_repo.get_by_version_id(link.child_version_id)
        return False

    def _check(self, dto: BlockDto, existing: Block | None = None) -> BlockValidation:
        res = BlockValidation()
        err = res.errors.append

        if not dto.name or not dto.registry_name:
            err("name and registry_name are required")
            return res
        if not dto.versions or len(dto.versions) != 1:
            err("send exactly one version")
            return res
        code = dto.versions[0].code
        if not code or not code.strip():
            err("code is required")
            return res
        if not USER_FILE_NAME.fullmatch(dto.registry_name):
            err("registry_name must be lowercase letters, digits and underscores")
            return res
        if existing and (dto.name != existing.name or dto.registry_name != existing.registry_name):
            err("name and registry_name can't change, create a new block instead")
            return res

        try:
            tree = ast.parse(code)
        except SyntaxError as e:
            err(f"Syntax error on line {e.lineno}: {e.msg}")
            return res

        cls = self._find_class(tree, dto.name)
        if not cls:
            err(f"Class '{dto.name}' must be defined exactly once at the top level of the code.")
            return res

        try:
            base_registry, base_name, first = self._resolve_base(tree, cls)
        except ValueError as e:
            err(str(e))
            return res
        
        imports = self._get_import_map(tree)
        if dto.name in imports:
            err(
                f"Class name '{dto.name}' shadows the import '{imports[dto.name]}'. "
            )
            return res

        if (base_registry, base_name) == (dto.registry_name, dto.name):
            err("A block can't extend itself.")
            return res

        base = self.block_repo.get_by_name_and_registry(base_name, base_registry)
        if not base:
            err(f"Base class '{base_registry}.{base_name}' does not exist in the block library.")
            return res
        if not base.versions:
            err(f"Base class '{base_registry}.{base_name}' has no versions.")
            return res

        base_version = base.versions[0]
        root_id = base.id if base.source == "external" else base.root_id

        if existing:
            if root_id != existing.root_id:
                err("A block can't change its root (for example from Module to Dataset).")
                return res
            if self._would_loop(existing.id, base):
                err(f"Extending '{base_name}' would create an inheritance loop.")
                return res

        abstract = self._abstract_methods(cls)
        concrete = self._method_names(cls) - abstract
        pending = (set(base_version.required_methods or []) | abstract) - concrete

        if pending and not abstract:
            err(f"Missing required methods: {', '.join(sorted(pending))}")
            return res

        res.root_id = root_id
        res.base_version_id = base_version.id
        res.pending = sorted(pending)
        res.params = self._derive_params(cls)
        return res

    def _existing_for(self, dto: BlockDto) -> Block | None:
        return self._load_for_edit(dto.id) if dto.id else None

    def validate(self, dto: BlockDto) -> None:
        res = self._check(dto, self._existing_for(dto))
        if res.errors:
            raise HTTPException(422, detail=res.errors)

    # ───────────── write ─────────────

    def _load_for_edit(self, block_id: int) -> Block:
        block = self.block_repo.get_with_versions(block_id)
        if not block:
            raise HTTPException(404, "Block not found")
        if block.source != "user":
            raise HTTPException(403, "Only user blocks can be edited")
        return block

    def _build_version(self, dto: BlockDto, res: BlockValidation, number: int) -> BlockVersion:
        v = dto.versions[0]
        now = datetime.now(timezone.utc)
        version = BlockVersion(
            version=number,
            code=v.code,
            params=res.params,   # from the code, never the client
            inputs=[p.model_dump() for p in (v.inputs or [])],
            outputs=[p.model_dump() for p in (v.outputs or [])],
            required_methods=res.pending,
            validated_at=now,
            create_date=now,
        )
        version.links.append(
            BlockLink(
                kind=LinkKind.EXTENDS,
                slot_name=None,
                position=0,
                child_version_id=res.base_version_id,
            )
        )
        return version

    def save(self, dto: BlockDto) -> BlockDto:
        existing = self._existing_for(dto)
        res = self._check(dto, existing)
        if res.errors:
            raise HTTPException(422, detail=res.errors)

        if existing:
            number = max((v.version for v in existing.versions), default=0) + 1
            existing.versions.append(self._build_version(dto, res, number))
            block = existing
        else:
            block = Block(
                name=dto.name,
                registry_name=dto.registry_name,
                source="user",
                root_id=res.root_id,
            )
            block.versions.append(self._build_version(dto, res, number=1))

        return BlockDto.model_validate(self.block_repo.save(block))