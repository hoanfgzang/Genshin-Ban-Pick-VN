from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database import get_db
from ..core.deps import get_current_user
from ..core.errors import bad_request, not_found
from ..models.match import Match
from ..models.notification import Notification
from ..models.user import User
from ..schemas.match import MatchState
from ..schemas.notifications import (
    NewCharacterNoticeItem,
    NotificationItemResponse,
    NotificationListResponse,
    NotificationSenderInfo,
    RespondNotificationRequest,
    SendMatchInviteRequest,
)
from ..services.avatar import resolve_avatar_url
from ..services.character_sync import SYSTEM_SENDER_ID
from ..services.notification_manager import notification_manager

router = APIRouter(prefix="/api", tags=["notifications"])

INVITE_COOLDOWN_SECONDS = 60


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _build_notification_item(
    notif: Notification,
    sender: User | None,
    match: Match | None,
    parsed_state: MatchState | None = None,
) -> NotificationItemResponse:
    if notif.kind == "new_characters" or notif.sender_user_id == SYSTEM_SENDER_ID:
        sender_info = NotificationSenderInfo(
            user_id=SYSTEM_SENDER_ID,
            uid=SYSTEM_SENDER_ID,
            display_name="Hệ thống",
            avatar_url=None,
        )
        raw_chars = (notif.payload_json or {}).get("characters") if isinstance(notif.payload_json, dict) else None
        characters: list[NewCharacterNoticeItem] = []
        if isinstance(raw_chars, list):
            for entry in raw_chars:
                if not isinstance(entry, dict):
                    continue
                try:
                    characters.append(NewCharacterNoticeItem.model_validate(entry))
                except Exception:
                    continue
        valid_status = (
            notif.status if notif.status in ("pending", "added", "dismissed") else "pending"
        )
        return NotificationItemResponse(
            id=notif.id,
            kind="new_characters",
            status=valid_status,  # type: ignore[arg-type]
            is_read=bool(notif.is_read),
            sender=sender_info,
            match_code=None,
            match_status=None,
            match_format=None,
            ruleset_name=None,
            characters=characters,
            created_at=notif.created_at,
            responded_at=notif.responded_at,
        )

    sender_info = (
        NotificationSenderInfo(
            user_id=sender.id,
            uid=sender.uid,
            display_name=sender.display_name,
            avatar_url=resolve_avatar_url(sender.uid, sender.avatar),
        )
        if sender is not None
        else NotificationSenderInfo(
            user_id=notif.sender_user_id,
            uid="000000000",
            display_name="Người chơi",
            avatar_url=None,
        )
    )

    state = parsed_state
    if state is None and match is not None:
        try:
            state = MatchState.model_validate(match.state_json)
        except Exception:
            state = None

    return NotificationItemResponse(
        id=notif.id,
        kind="match_invite",
        status=notif.status if notif.status in ("pending", "accepted", "declined") else "pending",  # type: ignore[arg-type]
        is_read=bool(notif.is_read),
        sender=sender_info,
        match_code=notif.match_code,
        match_status=state.status if state is not None else None,
        match_format=state.format if state is not None else None,
        ruleset_name=match.ruleset_name if match is not None else (state.ruleset_name if state else None),
        created_at=notif.created_at,
        responded_at=notif.responded_at,
    )


@router.post("/matches/{code}/invites", response_model=NotificationItemResponse)
async def send_match_invite(
    code: str,
    body: SendMatchInviteRequest,
    sender: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationItemResponse:
    clean_uid = body.target_uid.strip()
    target_res = await db.execute(select(User).where(User.uid == clean_uid))
    target = target_res.scalar_one_or_none()
    if not target:
        raise not_found(
            "USER_NOT_FOUND",
            f"Không tìm thấy người chơi có UID {clean_uid}.",
            error_key="error.user.notFoundByUid",
            params={"uid": clean_uid},
        )

    if target.id == sender.id:
        raise bad_request(
            "CANNOT_INVITE_SELF",
            "Bạn không thể tự mời chính mình.",
            error_key="error.invite.cannotInviteSelf",
        )

    clean_code = code.strip().upper()
    match_res = await db.execute(select(Match).where(Match.code == clean_code))
    match = match_res.scalar_one_or_none()
    if not match:
        raise not_found(
            "MATCH_NOT_FOUND",
            "Không tìm thấy phòng đấu.",
            error_key="error.match.notFound",
        )

    state = MatchState.model_validate(match.state_json)
    if state.status != "lobby":
        raise bad_request(
            "MATCH_NOT_IN_LOBBY",
            "Phòng đấu đã bắt đầu hoặc kết thúc, không thể gửi lời mời.",
            error_key="error.invite.matchNotInLobby",
        )

    seated_user_ids: set[str] = set()
    for s_key in ("blue", "red"):
        side_obj = state.sides[s_key]  # type: ignore[index]
        if state.format == "3v3" and side_obj.members:
            for member in side_obj.members:
                if member.player:
                    seated_user_ids.add(member.player.user_id)
        elif side_obj.player:
            seated_user_ids.add(side_obj.player.user_id)

    if target.id in seated_user_ids:
        raise bad_request(
            "ALREADY_IN_MATCH",
            "Người chơi này đã có mặt trong phòng đấu.",
            error_key="error.invite.alreadyInMatch",
        )

    capacity = 6 if state.format == "3v3" else 2
    if len(seated_user_ids) >= capacity:
        raise bad_request(
            "MATCH_FULL",
            f"Phòng đấu đã đủ {capacity} người chơi.",
            error_key="error.invite.matchFull",
        )

    now = datetime.now(timezone.utc)
    recent_stmt = (
        select(Notification)
        .where(
            Notification.sender_user_id == sender.id,
            Notification.recipient_user_id == target.id,
            Notification.match_code == match.code,
            Notification.status == "pending",
        )
        .order_by(Notification.created_at.desc())
        .limit(1)
    )
    recent = (await db.execute(recent_stmt)).scalar_one_or_none()
    if recent is not None:
        elapsed = (now - _ensure_utc(recent.created_at)).total_seconds()
        if elapsed < INVITE_COOLDOWN_SECONDS:
            wait_sec = max(1, int(INVITE_COOLDOWN_SECONDS - elapsed))
            raise bad_request(
                "INVITE_COOLDOWN",
                f"Bạn vừa mời người chơi này. Vui lòng đợi {wait_sec}s trước khi mời lại.",
                error_key="error.invite.cooldown",
                params={"seconds": wait_sec},
            )

    notif = Notification(
        recipient_user_id=target.id,
        sender_user_id=sender.id,
        kind="match_invite",
        match_code=match.code,
        status="pending",
        is_read=False,
        created_at=now,
    )
    db.add(notif)
    await db.commit()
    await db.refresh(notif)

    dto = _build_notification_item(notif, sender, match, parsed_state=state)
    await notification_manager.send_to_user(
        target.id,
        {
            "type": "notification:new",
            "notification": dto.model_dump(by_alias=True, mode="json"),
        },
    )
    return dto


@router.get("/me/notifications", response_model=NotificationListResponse)
async def list_my_notifications(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationListResponse:
    stmt = (
        select(Notification)
        .where(Notification.recipient_user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(30)
    )
    rows = list((await db.execute(stmt)).scalars().all())

    unread_res = await db.execute(
        select(func.count(Notification.id)).where(
            Notification.recipient_user_id == user.id,
            Notification.is_read.is_(False),
        )
    )
    unread_count = int(unread_res.scalar_one() or 0)

    if not rows:
        return NotificationListResponse(items=[], unread_count=unread_count)

    sender_ids = {r.sender_user_id for r in rows if r.sender_user_id != SYSTEM_SENDER_ID}
    senders_by_id: dict[str, User] = {}
    if sender_ids:
        senders_res = await db.execute(select(User).where(User.id.in_(sender_ids)))
        senders_by_id = {u.id: u for u in senders_res.scalars().all()}

    match_codes = {r.match_code for r in rows if r.match_code}
    matches_by_code: dict[str, Match] = {}
    if match_codes:
        matches_res = await db.execute(select(Match).where(Match.code.in_(match_codes)))
        matches_by_code = {m.code: m for m in matches_res.scalars().all()}

    items = [
        _build_notification_item(
            r,
            senders_by_id.get(r.sender_user_id),
            matches_by_code.get(r.match_code) if r.match_code else None,
        )
        for r in rows
    ]
    return NotificationListResponse(items=items, unread_count=unread_count)


@router.post("/me/notifications/read-all")
async def mark_all_notifications_read(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    await db.execute(
        update(Notification)
        .where(
            Notification.recipient_user_id == user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    await db.commit()
    await notification_manager.send_to_user(user.id, {"type": "notification:read_all"})
    return {"ok": True}


@router.post(
    "/me/notifications/{notification_id}/respond",
    response_model=NotificationItemResponse,
)
async def respond_to_notification(
    notification_id: str,
    body: RespondNotificationRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationItemResponse:
    res = await db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.recipient_user_id == user.id,
        )
    )
    notif = res.scalar_one_or_none()
    if not notif:
        raise not_found(
            "NOTIFICATION_NOT_FOUND",
            "Không tìm thấy thông báo.",
            error_key="error.invite.notFound",
        )

    if notif.kind == "new_characters":
        if body.action not in ("add", "dismiss"):
            raise bad_request(
                "INVALID_NOTIFICATION_ACTION",
                "Hành động không hợp lệ cho thông báo nhân vật mới.",
                error_key="error.notifications.invalidAction",
            )
        notif.status = "added" if body.action == "add" else "dismissed"
        notif.is_read = True
        notif.responded_at = datetime.now(timezone.utc)
        db.add(notif)
        await db.commit()
        await db.refresh(notif)

        dto = _build_notification_item(notif, None, None)
        await notification_manager.send_to_user(
            user.id,
            {
                "type": "notification:updated",
                "notification": dto.model_dump(by_alias=True, mode="json"),
            },
        )
        return dto

    if body.action not in ("accept", "decline"):
        raise bad_request(
            "INVALID_NOTIFICATION_ACTION",
            "Hành động không hợp lệ cho lời mời trận đấu.",
            error_key="error.notifications.invalidAction",
        )

    notif.status = "accepted" if body.action == "accept" else "declined"
    notif.is_read = True
    notif.responded_at = datetime.now(timezone.utc)
    db.add(notif)
    await db.commit()
    await db.refresh(notif)

    sender = (
        await db.execute(select(User).where(User.id == notif.sender_user_id))
    ).scalar_one_or_none()
    match = (
        (await db.execute(select(Match).where(Match.code == notif.match_code))).scalar_one_or_none()
        if notif.match_code
        else None
    )

    dto = _build_notification_item(notif, sender, match)
    payload_json = dto.model_dump(by_alias=True, mode="json")

    await notification_manager.send_to_user(
        user.id,
        {"type": "notification:updated", "notification": payload_json},
    )
    await notification_manager.send_to_user(
        notif.sender_user_id,
        {
            "type": "invite:responded",
            "matchCode": notif.match_code,
            "status": notif.status,
            "responder": {
                "userId": user.id,
                "uid": user.uid,
                "displayName": user.display_name,
                "avatarUrl": resolve_avatar_url(user.uid, user.avatar),
            },
        },
    )
    return dto
