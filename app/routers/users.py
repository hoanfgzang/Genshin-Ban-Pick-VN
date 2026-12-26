from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..core.deps import get_optional_user
from ..core.errors import not_found
from ..models.inventory import UserCharacter
from ..models.match import Match
from ..models.user import User
from ..schemas.users import PublicUserCard, PublicUserProfile
from ..services.avatar import decode_data_avatar, resolve_avatar_url
from ..services.notification_manager import notification_manager
from .inventory import _load_inventory_dto
from .matches import build_match_summary

router = APIRouter(prefix="/api/users", tags=["users"])


def _to_public_card(
    user: User,
    raw_owned_count: int,
    *,
    viewer_id: str | None = None,
) -> PublicUserCard:
    is_public = bool(user.is_inventory_public)
    can_see_count = is_public or (viewer_id is not None and viewer_id == user.id)
    return PublicUserCard(
        id=user.id,
        uid=user.uid,
        display_name=user.display_name,
        avatar_url=resolve_avatar_url(user.uid, user.avatar),
        role="admin" if user.role == "admin" else "player",
        is_inventory_public=is_public,
        owned_count=int(raw_owned_count) if can_see_count else None,
        is_online=notification_manager.is_online(user.id),
        created_at=user.created_at,
    )


@router.get("", response_model=list[PublicUserCard])
async def search_users(
    q: str = Query(default=""),
    limit: int = Query(default=24, ge=1, le=50),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[PublicUserCard]:
    owned_col = func.count(UserCharacter.character_slug).label("owned_count")
    stmt = (
        select(User, owned_col)
        .outerjoin(UserCharacter, UserCharacter.user_id == User.id)
        .group_by(User.id)
    )

    search = q.strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                User.uid.ilike(pattern),
                User.display_name.ilike(pattern),
            )
        )

    stmt = stmt.order_by(User.created_at.desc()).limit(max(limit * 2, 50))
    res = await db.execute(stmt)
    viewer_id = viewer.id if viewer else None
    cards = [_to_public_card(u, int(cnt or 0), viewer_id=viewer_id) for u, cnt in res.all()]
    cards.sort(key=lambda item: (0 if item.is_online else 1, -item.created_at.timestamp()))
    return cards[:limit]


@router.get("/{uid}/avatar")
async def get_user_avatar(
    uid: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    res = await db.execute(select(User).where(User.uid == uid.strip()))
    user = res.scalar_one_or_none()
    if not user:
        raise not_found(
            "USER_NOT_FOUND",
            "Không tìm thấy người chơi này.",
            error_key="error.user.notFound",
        )
    decoded = decode_data_avatar(user.avatar)
    if decoded is None:
        raise not_found(
            "AVATAR_NOT_FOUND",
            "Người chơi chưa đặt ảnh đại diện tải lên.",
            error_key="error.user.avatarNotFound",
        )
    raw_bytes, mime = decoded
    return Response(
        content=raw_bytes,
        media_type=mime,
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get("/{uid}", response_model=PublicUserProfile)
async def get_public_user_profile(
    uid: str,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> PublicUserProfile:
    res = await db.execute(select(User).where(User.uid == uid.strip()))
    target = res.scalar_one_or_none()
    if not target:
        raise not_found(
            "USER_NOT_FOUND",
            "Không tìm thấy người chơi này.",
            error_key="error.user.notFound",
        )

    is_public = bool(target.is_inventory_public)
    can_view_inventory = is_public or (viewer is not None and viewer.id == target.id)
    inventory_dto = await _load_inventory_dto(db, target.id) if can_view_inventory else None
    owned_count = len(inventory_dto.characters) if inventory_dto is not None else None

    match_stmt = (
        select(Match)
        .where(
            or_(
                Match.host_user_id == target.id,
                Match.blue_user_id == target.id,
                Match.red_user_id == target.id,
                Match.participant_user_ids.contains(f",{target.id},"),
            )
        )
        .order_by(Match.created_at.desc())
        .limit(10)
    )
    match_res = await db.execute(match_stmt)
    recent_matches = [build_match_summary(m) for m in match_res.scalars().all()]

    return PublicUserProfile(
        id=target.id,
        uid=target.uid,
        display_name=target.display_name,
        avatar_url=resolve_avatar_url(target.uid, target.avatar),
        role="admin" if target.role == "admin" else "player",
        is_inventory_public=is_public,
        owned_count=owned_count,
        is_online=notification_manager.is_online(target.id),
        created_at=target.created_at,
        inventory=inventory_dto,
        recent_matches=recent_matches,
    )
