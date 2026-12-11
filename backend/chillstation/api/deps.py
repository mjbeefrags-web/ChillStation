from __future__ import annotations

from collections.abc import Iterator

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..context import Context
from ..security import check_access


def get_ctx(request: Request) -> Context:
    return request.app.state.ctx


def get_db(request: Request) -> Iterator[Session]:
    with request.app.state.ctx.Session() as session:
        yield session


def access(request: Request, session: Session = Depends(get_db)) -> str:
    """Every private endpoint depends on this: local computer, a paired device, or 401."""
    settings = request.app.state.ctx.settings
    try:
        return check_access(request, session, settings.auth, settings.trust_local)
    finally:
        session.rollback()  # don't hold a read transaction open for long responses (SSE, audio)


def local_only(how: str = Depends(access)) -> str:
    """Things that touch this computer's disk (import folders, export paths)."""
    if how not in ("local", "open"):
        raise HTTPException(403, "That only works on the computer running ChillStation.")
    return how


def get_or_404(session: Session, model, pk: int, what: str = "That item"):
    obj = session.get(model, pk)
    if obj is None:
        raise HTTPException(404, f"{what} doesn't exist anymore.")
    return obj
