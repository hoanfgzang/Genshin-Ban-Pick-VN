from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ..core.database import Base


class DiscoveredCharacter(Base):
    __tablename__ = "discovered_characters"

    slug: Mapped[str] = mapped_column(String(80), primary_key=True)
    char_id: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    data_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    discovered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class CatalogSyncState(Base):
    __tablename__ = "catalog_sync_state"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default="characters")
    last_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    next_check_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    last_status: Mapped[str] = mapped_column(String(16), default="never", nullable=False)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    last_found_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    notified_slugs_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
