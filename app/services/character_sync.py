from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..core.config import get_settings
from ..data_loader import get_characters, set_dynamic_characters
from ..models.catalog_sync import CatalogSyncState, DiscoveredCharacter
from ..models.notification import Notification
from ..models.user import User
from .notification_manager import notification_manager

logger = logging.getLogger(__name__)

SYNC_STATE_ID = "characters"
SCHEDULER_INITIAL_DELAY_SECONDS = 15
SCHEDULER_WAKE_INTERVAL_SECONDS = 3600
RETRY_AFTER_ERROR_HOURS = 6
SYSTEM_SENDER_ID = "system"

ELEMENTS = {
    "Fire": "pyro",
    "Water": "hydro",
    "Wind": "anemo",
    "Electric": "electro",
    "Grass": "dendro",
    "Ice": "cryo",
    "Rock": "geo",
}

WEAPONS = {
    "WEAPON_SWORD_ONE_HAND": "sword",
    "WEAPON_CLAYMORE": "claymore",
    "WEAPON_POLE": "polearm",
    "WEAPON_BOW": "bow",
    "WEAPON_CATALYST": "catalyst",
}

YATTA_HEADERS = {"User-Agent": "GenshinBanPickVN/1.0", "Cache-Control": "no-cache"}


@dataclass
class CharacterSyncResult:
    checked: bool
    status: str
    new_characters: list[dict[str, Any]]
    notified_users: int
    last_checked_at: datetime | None
    next_check_at: datetime | None
    last_error: str | None = None


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def _normalize_remote_avatar(
    char_id: str,
    info: dict[str, Any],
    vi_names: dict[str, str],
    ko_names: dict[str, str],
) -> dict[str, Any] | None:
    if char_id.startswith(("10000005", "10000007")):
        return None
    en_name = str(info.get("name") or "").strip()
    if not en_name:
        return None

    slug = _slugify(str(info.get("route") or en_name))
    if not slug:
        return None

    rank = int(info.get("rank", 4) or 4)
    rarity = 5 if rank >= 5 else 4
    release_ts = info.get("release")
    release_iso = (
        datetime.fromtimestamp(release_ts, tz=timezone.utc).date().isoformat()
        if isinstance(release_ts, (int, float)) and release_ts > 0
        else None
    )
    source_icon = str(info.get("icon") or "").strip()
    icon_url = f"https://gi.yatta.moe/assets/UI/{source_icon}.png" if source_icon else f"/characters/{slug}.png"

    return {
        "id": char_id,
        "slug": slug,
        "name": en_name,
        "names": {
            "vi": vi_names.get(char_id) or en_name,
            "en": en_name,
            "ko": ko_names.get(char_id) or en_name,
        },
        "rarity": rarity,
        "element": ELEMENTS.get(str(info.get("element") or "")),
        "weapon": WEAPONS.get(str(info.get("weaponType") or ""), "sword"),
        "region": (str(info.get("region") or "").lower()) or None,
        "release": release_iso,
        "icon": icon_url,
        "card": None,
    }


async def load_dynamic_characters_into_cache(
    session_factory: async_sessionmaker[AsyncSession],
) -> list[dict[str, Any]]:
    async with session_factory() as db:
        rows = (
            await db.execute(
                select(DiscoveredCharacter).order_by(DiscoveredCharacter.discovered_at.asc())
            )
        ).scalars().all()
    chars = [dict(row.data_json) for row in rows if isinstance(row.data_json, dict)]
    set_dynamic_characters(chars)
    return chars


async def _fetch_locale_items(
    client: httpx.AsyncClient,
    url: str,
) -> dict[str, dict[str, Any]]:
    res = await client.get(url, params={"_": int(time.time())}, headers=YATTA_HEADERS)
    res.raise_for_status()
    payload = res.json()
    items = payload.get("data", {}).get("items", {})
    return items if isinstance(items, dict) else {}


async def fetch_remote_characters(base_url: str | None = None) -> list[dict[str, Any]]:
    root = (base_url or get_settings().YATTA_API_BASE_URL).rstrip("/")
    async with httpx.AsyncClient(timeout=20.0) as client:
        en_items = await _fetch_locale_items(client, f"{root}/en/avatar")
        vi_names: dict[str, str] = {}
        ko_names: dict[str, str] = {}
        try:
            vi_raw = await _fetch_locale_items(client, f"{root}/vi/avatar")
            vi_names = {
                str(k): str(v.get("name") or "").strip()
                for k, v in vi_raw.items()
                if isinstance(v, dict) and str(v.get("name") or "").strip()
            }
        except Exception:
            logger.warning("Không tải được bảng tên tiếng Việt từ gi.yatta.moe")
        try:
            ko_raw = await _fetch_locale_items(client, f"{root}/kr/avatar")
            ko_names = {
                str(k): str(v.get("name") or "").strip()
                for k, v in ko_raw.items()
                if isinstance(v, dict) and str(v.get("name") or "").strip()
            }
        except Exception:
            logger.warning("Không tải được bảng tên tiếng Hàn từ gi.yatta.moe")

    out: list[dict[str, Any]] = []
    for raw_id, info in en_items.items():
        if not isinstance(info, dict):
            continue
        char = _normalize_remote_avatar(str(raw_id), info, vi_names, ko_names)
        if char is not None:
            out.append(char)
    out.sort(key=lambda c: (c.get("release") or "9999", str(c["id"])))
    return out


def _build_new_character_ws_payload(
    notif: Notification,
    chars_payload: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "type": "notification:new",
        "notification": {
            "id": notif.id,
            "kind": "new_characters",
            "status": notif.status,
            "isRead": bool(notif.is_read),
            "sender": {
                "userId": SYSTEM_SENDER_ID,
                "uid": SYSTEM_SENDER_ID,
                "displayName": "Hệ thống",
                "avatarUrl": None,
            },
            "matchCode": None,
            "matchStatus": None,
            "matchFormat": None,
            "rulesetName": None,
            "characters": chars_payload,
            "createdAt": notif.created_at.isoformat(),
            "respondedAt": notif.responded_at.isoformat() if notif.responded_at else None,
        },
    }


def _to_notice_char_payload(char: dict[str, Any]) -> dict[str, Any]:
    return {
        "slug": char["slug"],
        "name": char["name"],
        "names": char.get("names") or {"vi": char["name"], "en": char["name"], "ko": char["name"]},
        "rarity": int(char.get("rarity", 5)),
        "element": char.get("element"),
        "weapon": char.get("weapon") or "sword",
        "icon": char.get("icon") or f"/characters/{char['slug']}.png",
        "release": char.get("release"),
    }


async def check_for_new_characters(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    force: bool = False,
    now_override: datetime | None = None,
) -> CharacterSyncResult:
    settings = get_settings()
    interval_days = max(1, int(settings.AUTO_SYNC_CHARACTERS_INTERVAL_DAYS))
    now = now_override or datetime.now(timezone.utc)

    async with session_factory() as db:
        state = await db.get(CatalogSyncState, SYNC_STATE_ID)
        if state is None:
            state = CatalogSyncState(
                id=SYNC_STATE_ID,
                last_status="never",
                last_found_count=0,
                notified_slugs_json=[],
            )
            db.add(state)
            await db.flush()

        next_due = _ensure_utc(state.next_check_at)
        if not force and next_due is not None and next_due > now:
            return CharacterSyncResult(
                checked=False,
                status=state.last_status,
                new_characters=[],
                notified_users=0,
                last_checked_at=_ensure_utc(state.last_checked_at),
                next_check_at=next_due,
                last_error=state.last_error,
            )

        try:
            remote_chars = await fetch_remote_characters(settings.YATTA_API_BASE_URL)
        except Exception as exc:
            err_msg = str(exc)[:300]
            state.last_checked_at = now
            state.next_check_at = now + timedelta(hours=RETRY_AFTER_ERROR_HOURS)
            state.last_status = "error"
            state.last_error = err_msg
            await db.commit()
            logger.warning("Kiểm tra nhân vật mới thất bại: %s", err_msg)
            return CharacterSyncResult(
                checked=True,
                status="error",
                new_characters=[],
                notified_users=0,
                last_checked_at=now,
                next_check_at=state.next_check_at,
                last_error=err_msg,
            )

        existing_rows = (await db.execute(select(DiscoveredCharacter))).scalars().all()
        known_ids = {str(c["id"]) for c in get_characters()} | {r.char_id for r in existing_rows}
        known_slugs = {str(c["slug"]) for c in get_characters()} | {r.slug for r in existing_rows}

        newly_discovered: list[dict[str, Any]] = []
        for char in remote_chars:
            cid = str(char["id"])
            slug = str(char["slug"])
            if cid in known_ids or slug in known_slugs:
                continue
            db.add(
                DiscoveredCharacter(
                    slug=slug,
                    char_id=cid,
                    data_json=char,
                    discovered_at=now,
                )
            )
            newly_discovered.append(char)
            known_ids.add(cid)
            known_slugs.add(slug)

        notified_slugs = set(state.notified_slugs_json or [])
        to_notify = [c for c in newly_discovered if c["slug"] not in notified_slugs]

        created_notifs: list[Notification] = []
        chars_payload = [_to_notice_char_payload(c) for c in to_notify]
        if to_notify:
            user_ids = list((await db.execute(select(User.id))).scalars().all())
            for uid in user_ids:
                notif = Notification(
                    recipient_user_id=uid,
                    sender_user_id=SYSTEM_SENDER_ID,
                    kind="new_characters",
                    match_code=None,
                    payload_json={"characters": chars_payload},
                    status="pending",
                    is_read=False,
                    created_at=now,
                )
                db.add(notif)
                created_notifs.append(notif)
            notified_slugs.update(c["slug"] for c in to_notify)
            state.notified_slugs_json = sorted(notified_slugs)

        state.last_checked_at = now
        state.next_check_at = now + timedelta(days=interval_days)
        state.last_status = "ok"
        state.last_error = None
        state.last_found_count = len(newly_discovered)
        await db.commit()

    if newly_discovered:
        await load_dynamic_characters_into_cache(session_factory)

    if created_notifs:
        await asyncio.gather(
            *(
                notification_manager.send_to_user(
                    notif.recipient_user_id,
                    _build_new_character_ws_payload(notif, chars_payload),
                )
                for notif in created_notifs
            ),
            return_exceptions=True,
        )

    return CharacterSyncResult(
        checked=True,
        status="ok",
        new_characters=newly_discovered,
        notified_users=len(created_notifs),
        last_checked_at=now,
        next_check_at=now + timedelta(days=interval_days),
        last_error=None,
    )


async def run_character_sync_scheduler(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await asyncio.sleep(SCHEDULER_INITIAL_DELAY_SECONDS)
    while True:
        try:
            await check_for_new_characters(session_factory, force=False)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Lỗi không mong đợi trong character sync scheduler")
        await asyncio.sleep(SCHEDULER_WAKE_INTERVAL_SECONDS)
