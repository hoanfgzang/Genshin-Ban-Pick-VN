from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import get_settings
from ..core.database import get_db
from ..core.deps import require_super_admin
from ..models.catalog_sync import CatalogSyncState, DiscoveredCharacter
from ..models.user import User
from ..schemas.auth import CamelModel
from ..services.character_sync import SYNC_STATE_ID, check_for_new_characters
from ..services.notification_manager import notification_manager

router = APIRouter(prefix="/api/admin/catalog-sync", tags=["admin-catalog-sync"])


class CatalogSyncStatusResponse(CamelModel):
    enabled: bool
    interval_days: int
    last_checked_at: datetime | None = None
    next_check_at: datetime | None = None
    last_status: str = "never"
    last_error: str | None = None
    last_found_count: int = 0
    dynamic_character_count: int = 0


class CatalogSyncCheckResponse(CatalogSyncStatusResponse):
    checked: bool
    new_characters: list[dict[str, Any]]
    notified_users: int


@router.get("/status", response_model=CatalogSyncStatusResponse)
async def get_catalog_sync_status(
    _admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> CatalogSyncStatusResponse:
    settings = get_settings()
    state = await db.get(CatalogSyncState, SYNC_STATE_ID)
    dyn_count = int(
        (await db.execute(select(func.count(DiscoveredCharacter.slug)))).scalar_one() or 0
    )
    return CatalogSyncStatusResponse(
        enabled=settings.AUTO_SYNC_CHARACTERS_ENABLED,
        interval_days=max(1, int(settings.AUTO_SYNC_CHARACTERS_INTERVAL_DAYS)),
        last_checked_at=state.last_checked_at if state else None,
        next_check_at=state.next_check_at if state else None,
        last_status=state.last_status if state else "never",
        last_error=state.last_error if state else None,
        last_found_count=state.last_found_count if state else 0,
        dynamic_character_count=dyn_count,
    )


@router.post("/check", response_model=CatalogSyncCheckResponse)
async def trigger_catalog_sync_check(
    _req: Request,
    _admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
) -> CatalogSyncCheckResponse:
    settings = get_settings()
    session_factory = notification_manager._session_factory
    if session_factory is None:
        raise RuntimeError("NotificationManager session factory is not bound.")
    result = await check_for_new_characters(session_factory, force=True)
    dyn_count = int(
        (await db.execute(select(func.count(DiscoveredCharacter.slug)))).scalar_one() or 0
    )
    return CatalogSyncCheckResponse(
        enabled=settings.AUTO_SYNC_CHARACTERS_ENABLED,
        interval_days=max(1, int(settings.AUTO_SYNC_CHARACTERS_INTERVAL_DAYS)),
        last_checked_at=result.last_checked_at,
        next_check_at=result.next_check_at,
        last_status=result.status,
        last_error=result.last_error,
        last_found_count=len(result.new_characters),
        dynamic_character_count=dyn_count,
        checked=result.checked,
        new_characters=result.new_characters,
        notified_users=result.notified_users,
    )
