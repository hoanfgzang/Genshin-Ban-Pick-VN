from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field

from .auth import CamelModel
from .inventory import InventoryDTO
from .match import MatchSummaryResponse


class PublicUserCard(CamelModel):
    id: str
    uid: str
    display_name: str
    avatar_url: str | None = None
    role: Literal["player", "admin"] = "player"
    is_inventory_public: bool = True
    owned_count: int | None = None
    is_online: bool = False
    created_at: datetime


class PublicUserProfile(PublicUserCard):
    inventory: InventoryDTO | None = None
    recent_matches: list[MatchSummaryResponse] = Field(default_factory=list)
