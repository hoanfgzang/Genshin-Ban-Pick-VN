from __future__ import annotations

import math
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..core.deps import get_current_user, require_super_admin
from ..core.errors import not_found, too_many_requests
from ..models.feedback import Feedback
from ..models.user import User
from ..schemas.feedback import (
    CreateFeedbackRequest,
    FeedbackAdminItem,
    FeedbackStatus,
    FeedbackSubmittedResponse,
    UpdateFeedbackStatusRequest,
)

router = APIRouter(prefix="/api/feedbacks", tags=["feedbacks"])

FEEDBACK_COOLDOWN_SECONDS = 60


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _to_admin_item(fb: Feedback, user: User | None) -> FeedbackAdminItem:
    raw_status = fb.status
    status_val: FeedbackStatus = (
        raw_status if raw_status in ("new", "read", "acknowledged") else "new"
    )
    return FeedbackAdminItem(
        id=fb.id,
        user_id=fb.user_id,
        uid=user.uid if user is not None else fb.user_uid,
        display_name=user.display_name if user is not None else fb.user_display_name,
        title=fb.title,
        content=fb.content,
        status=status_val,
        created_at=_ensure_utc(fb.created_at),
        updated_at=_ensure_utc(fb.updated_at),
    )


@router.post("", response_model=FeedbackSubmittedResponse)
async def create_feedback(
    body: CreateFeedbackRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FeedbackSubmittedResponse:
    now = datetime.now(timezone.utc)
    if FEEDBACK_COOLDOWN_SECONDS > 0:
        last_res = await db.execute(
            select(Feedback.created_at)
            .where(Feedback.user_id == user.id)
            .order_by(Feedback.created_at.desc())
            .limit(1)
        )
        last_created = last_res.scalar_one_or_none()
        if last_created is not None:
            elapsed = (now - _ensure_utc(last_created)).total_seconds()
            if elapsed < FEEDBACK_COOLDOWN_SECONDS:
                remaining = max(1, math.ceil(FEEDBACK_COOLDOWN_SECONDS - elapsed))
                raise too_many_requests(
                    "FEEDBACK_COOLDOWN",
                    f"Bạn vừa gửi góp ý gần đây. Vui lòng đợi {remaining} giây trước khi gửi tiếp.",
                    error_key="error.feedback.cooldown",
                    params={"seconds": remaining},
                )

    item = Feedback(
        user_id=user.id,
        user_uid=user.uid,
        user_display_name=user.display_name,
        title=body.title,
        content=body.content,
        status="new",
        created_at=now,
        updated_at=now,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return FeedbackSubmittedResponse(id=item.id, created_at=_ensure_utc(item.created_at))


@router.get("", response_model=list[FeedbackAdminItem])
async def list_feedbacks(
    q: str = Query(default=""),
    status: FeedbackStatus | None = Query(default=None),
    _super_admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> list[FeedbackAdminItem]:
    stmt = select(Feedback, User).outerjoin(User, User.id == Feedback.user_id)

    search = q.strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                Feedback.title.ilike(pattern),
                Feedback.content.ilike(pattern),
                Feedback.user_uid.ilike(pattern),
                Feedback.user_display_name.ilike(pattern),
                User.display_name.ilike(pattern),
            )
        )
    if status is not None:
        stmt = stmt.where(Feedback.status == status)

    stmt = stmt.order_by(Feedback.created_at.desc())
    res = await db.execute(stmt)
    return [_to_admin_item(fb, u) for fb, u in res.all()]


@router.patch("/{feedback_id}/status", response_model=FeedbackAdminItem)
async def update_feedback_status(
    feedback_id: str,
    body: UpdateFeedbackStatusRequest,
    _super_admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> FeedbackAdminItem:
    res = await db.execute(
        select(Feedback, User)
        .outerjoin(User, User.id == Feedback.user_id)
        .where(Feedback.id == feedback_id)
    )
    row = res.one_or_none()
    if not row:
        raise not_found(
            "FEEDBACK_NOT_FOUND",
            "Không tìm thấy mục góp ý.",
            error_key="error.feedback.notFound",
        )

    fb, user = row
    fb.status = body.status
    fb.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(fb)
    return _to_admin_item(fb, user)


@router.delete("/{feedback_id}")
async def delete_feedback(
    feedback_id: str,
    _super_admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    res = await db.execute(select(Feedback).where(Feedback.id == feedback_id))
    fb = res.scalar_one_or_none()
    if not fb:
        raise not_found(
            "FEEDBACK_NOT_FOUND",
            "Không tìm thấy mục góp ý.",
            error_key="error.feedback.notFound",
        )

    await db.delete(fb)
    await db.commit()
    return {"ok": True}
