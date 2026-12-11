"""The public "Suggest a feature" board used by the website and the app.

Public on purpose (no device pairing), so it is rate-limited, size-limited and
has a spam trap. Changing a suggestion's status is for the server's owner only.
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import Suggestion, SuggestionVote
from ..schemas import SuggestionIn, SuggestionOut, VoteIn
from .deps import get_ctx, get_db, local_only
from .system import throttle

router = APIRouter(prefix="/suggestions", tags=["suggestions"])


def _enabled(request: Request) -> None:
    if not get_ctx(request).settings.feedback:
        raise HTTPException(404, "Feature suggestions are turned off on this server.")


def _ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _out(s: Suggestion, voted: set[int]) -> SuggestionOut:
    out = SuggestionOut.model_validate(s)
    out.voted = s.id in voted
    return out


@router.get("", response_model=list[SuggestionOut], dependencies=[Depends(_enabled)])
def list_suggestions(sort: Literal["top", "new"] = "top", voter: str = Query(default="", max_length=64),
                     session: Session = Depends(get_db)):
    order = (Suggestion.votes.desc(), Suggestion.created_at.desc()) if sort == "top" \
        else (Suggestion.created_at.desc(),)
    items = session.scalars(select(Suggestion).order_by(*order).limit(100)).all()
    voted = set(session.scalars(select(SuggestionVote.suggestion_id).where(SuggestionVote.voter == voter))) \
        if voter else set()
    return [_out(s, voted) for s in items]


@router.post("", response_model=SuggestionOut, status_code=201, dependencies=[Depends(_enabled)])
def suggest(body: SuggestionIn, request: Request, session: Session = Depends(get_db)):
    throttle(f"suggest:{_ip(request)}", 5, 3600)
    if body.website:  # bots fill every field; people never see this one
        raise HTTPException(400, "Couldn't save that suggestion.")
    title = " ".join(body.title.split())
    same = session.scalar(select(Suggestion).where(func.lower(Suggestion.title) == title.lower()))
    if same:  # someone had the same idea: count it as a vote
        _vote(session, same, body.voter)
        return _out(same, {same.id})
    suggestion = Suggestion(title=title, body=body.body.strip(), kind=body.kind)
    session.add(suggestion)
    session.flush()
    session.add(SuggestionVote(suggestion_id=suggestion.id, voter=body.voter))
    session.commit()
    return _out(suggestion, {suggestion.id})


def _vote(session: Session, suggestion: Suggestion, voter: str) -> bool:
    try:
        session.add(SuggestionVote(suggestion_id=suggestion.id, voter=voter))
        session.flush()
    except IntegrityError:
        session.rollback()
        return False
    suggestion.votes += 1
    session.commit()
    return True


@router.post("/{suggestion_id}/vote", response_model=SuggestionOut, dependencies=[Depends(_enabled)])
def vote(suggestion_id: int, body: VoteIn, request: Request, session: Session = Depends(get_db)):
    throttle(f"vote:{_ip(request)}", 60, 3600)
    suggestion = session.get(Suggestion, suggestion_id)
    if suggestion is None:
        raise HTTPException(404, "That suggestion doesn't exist anymore.")
    _vote(session, suggestion, body.voter)
    session.refresh(suggestion)
    return _out(suggestion, {suggestion.id})


class StatusIn(BaseModel):
    status: Literal["open", "planned", "shipped"]


@router.patch("/{suggestion_id}", response_model=SuggestionOut, dependencies=[Depends(local_only)])
def set_status(suggestion_id: int, body: StatusIn, session: Session = Depends(get_db)):
    suggestion = session.get(Suggestion, suggestion_id)
    if suggestion is None:
        raise HTTPException(404, "That suggestion doesn't exist anymore.")
    suggestion.status = body.status
    session.commit()
    return _out(suggestion, set())
