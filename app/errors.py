# app/errors.py
import logging
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

log = logging.getLogger(__name__)


class DomainError(Exception):
    status_code = status.HTTP_400_BAD_REQUEST
    title = "Bad Request"

    def __init__(self, detail: str, errors: list[str] | None = None) -> None:
        super().__init__(detail)
        self.detail = detail
        self.errors = errors or [detail]


class EntityNotFoundError(DomainError):
    status_code = status.HTTP_404_NOT_FOUND
    title = "Entity Not Found"

    def __init__(self, entity: str, identifier: object) -> None:
        super().__init__(f"{entity} with identifier '{identifier}' was not found.")


class ConflictError(DomainError):
    status_code = status.HTTP_409_CONFLICT
    title = "Conflict"


class ForbiddenError(DomainError):
    status_code = status.HTTP_403_FORBIDDEN
    title = "Forbidden"


class ValidationFailed(DomainError):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
    title = "Validation Failed"

    def __init__(self, errors: list[str]) -> None:
        super().__init__("; ".join(errors), errors)


def _problem(request: Request, status_code: int, title: str, detail: str, errors: list[str]):
    return JSONResponse(
        status_code=status_code,
        media_type="application/problem+json",
        content={
            "type": f"urn:error:{title.lower().replace(' ', '-')}",
            "title": title,
            "status": status_code,
            "detail": detail,
            "errors": errors,
            "instance": request.url.path,
        },
    )


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def domain_error(request: Request, exc: DomainError):
        # 4xx means the caller made a mistake, so warning at most
        log.warning("%s %s -> %s: %s", request.method, request.url.path, exc.title, exc.detail)
        return _problem(request, exc.status_code, exc.title, exc.detail, exc.errors)

    @app.exception_handler(IntegrityError)
    async def integrity_error(request: Request, exc: IntegrityError):
        msg = str(exc.orig)
        if "duplicate key" in msg:
            log.warning("%s %s -> conflict: %s", request.method, request.url.path, msg.splitlines()[0])
            return _problem(request, 409, "Conflict", "That record already exists.", ["That record already exists."])
        log.error("%s %s -> integrity error: %s", request.method, request.url.path, msg)
        return _problem(request, 500, "Save Failed", "The record couldn't be saved.", ["The record couldn't be saved."])