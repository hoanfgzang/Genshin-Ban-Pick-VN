from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Response
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..core.deps import require_super_admin
from ..core.errors import not_found
from ..models.announcement import Announcement
from ..models.user import User
from ..schemas.announcement import (
    AnnouncementResponse,
    CreateAnnouncementRequest,
    UpdateAnnouncementRequest,
)

router = APIRouter(prefix="/api/announcements", tags=["announcements"])


def _to_response(item: Announcement) -> AnnouncementResponse:
    return AnnouncementResponse(
        id=item.id,
        title=item.title,
        content=item.content,
        version_tag=item.version_tag,
        is_pinned=item.is_pinned,
        author_user_id=item.author_user_id,
        author_uid=item.author_uid,
        author_display_name=item.author_display_name,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


@router.get("", response_model=list[AnnouncementResponse])
async def list_announcements(
    db: AsyncSession = Depends(get_db),
) -> list[AnnouncementResponse]:
    res = await db.execute(
        select(Announcement)
        .order_by(desc(Announcement.is_pinned), desc(Announcement.created_at))
        .limit(50)
    )
    return [_to_response(item) for item in res.scalars().all()]


@router.post("", response_model=AnnouncementResponse, status_code=201)
async def create_announcement(
    body: CreateAnnouncementRequest,
    user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> AnnouncementResponse:
    now = datetime.now(timezone.utc)
    item = Announcement(
        title=body.title,
        content=body.content,
        version_tag=body.version_tag,
        is_pinned=body.is_pinned,
        author_user_id=user.id,
        author_uid=user.uid,
        author_display_name=user.display_name,
        created_at=now,
        updated_at=now,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return _to_response(item)


@router.patch("/{announcement_id}", response_model=AnnouncementResponse)
async def update_announcement(
    announcement_id: str,
    body: UpdateAnnouncementRequest,
    _user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> AnnouncementResponse:
    res = await db.execute(select(Announcement).where(Announcement.id == announcement_id))
    item = res.scalar_one_or_none()
    if not item:
        raise not_found(
            "Không tìm thấy thông báo cập nhật.",
            error_key="error.announcement.notFound",
        )
    if body.title is not None:
        item.title = body.title
    if body.content is not None:
        item.content = body.content
    if "version_tag" in body.model_fields_set:
        item.version_tag = body.version_tag
    if body.is_pinned is not None:
        item.is_pinned = body.is_pinned
    item.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(item)
    return _to_response(item)


@router.delete("/{announcement_id}", status_code=204)
async def delete_announcement(
    announcement_id: str,
    _user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    res = await db.execute(select(Announcement).where(Announcement.id == announcement_id))
    item = res.scalar_one_or_none()
    if not item:
        raise not_found(
            "Không tìm thấy thông báo cập nhật.",
            error_key="error.announcement.notFound",
        )
    await db.delete(item)
    await db.commit()
    return Response(status_code=204)
