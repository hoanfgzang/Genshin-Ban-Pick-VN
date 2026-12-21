from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import field_validator

from .auth import CamelModel
from .match import MatchFormat, MatchStatus

NotificationKind = Literal["match_invite", "new_characters"]
NotificationStatus = Literal["pending", "accepted", "declined", "added", "dismissed"]


class NewCharacterNoticeItem(CamelModel):
    slug: str
    name: str
    names: dict[str, str] | None = None
    rarity: int = 5
    element: str | None = None
    weapon: str = "sword"
    icon: str
    release: str | None = None


class NotificationSenderInfo(CamelModel):
    user_id: str
    uid: str
    display_name: str
    avatar_url: str | None = None


class NotificationItemResponse(CamelModel):
    id: str
    kind: NotificationKind = "match_invite"
    status: NotificationStatus = "pending"
    is_read: bool = False
    sender: NotificationSenderInfo
    match_code: str | None = None
    match_status: MatchStatus | None = None
    match_format: MatchFormat | None = None
    ruleset_name: str | None = None
    characters: list[NewCharacterNoticeItem] | None = None
    created_at: datetime
    responded_at: datetime | None = None


class NotificationListResponse(CamelModel):
    items: list[NotificationItemResponse]
    unread_count: int


class SendMatchInviteRequest(CamelModel):
    target_uid: str

    @field_validator("target_uid")
    @classmethod
    def validate_target_uid(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Vui lòng nhập UID người chơi cần mời.")
        return s


class RespondNotificationRequest(CamelModel):
    action: Literal["accept", "decline", "add", "dismiss"]
