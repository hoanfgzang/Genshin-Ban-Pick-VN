from __future__ import annotations

import asyncio
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from fastapi import WebSocket
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..core.errors import AppError
from ..models.inventory import UserCharacter
from ..models.match import Match
from ..models.user import User
from ..schemas.match import (
    ActiveMatchInfo,
    DisconnectedPlayerInfo,
    MatchPlayerInfo,
    MatchState,
    SideName,
)
from . import draft_engine
from .avatar import resolve_avatar_url
from .traveler import normalize_traveler_inventory_dict


class RoomManager:
    AUTO_LOCK_NOTICE: dict[str, Any] = {
        "tone": "info",
        "key": "match.notice.autoLockWeapons",
        "message": "Hết thời gian chọn vũ khí — hệ thống đã tự động khóa vũ khí cả 2 bên.",
    }
    TEAM_CHAT_MAX_MESSAGES = 100
    TEAM_CHAT_MAX_LENGTH = 300
    TEAM_CHAT_RATE_WINDOW_SECONDS = 4.0
    TEAM_CHAT_RATE_MAX_MESSAGES = 5

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = {}
        self._ws_users: dict[WebSocket, str | None] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._phase_timers: dict[str, tuple[str, asyncio.Task[None]]] = {}
        self._session_factory: async_sessionmaker[AsyncSession] | None = None
        self._server_epoch: str = uuid4().hex
        self._state_versions: dict[str, int] = {}
        self._room_meta: dict[str, tuple[str, str]] = {}
        self._team_chats: dict[tuple[str, SideName], deque[dict[str, Any]]] = {}
        self._room_team_users: dict[str, dict[SideName, set[str]]] = {}
        self._room_member_indices: dict[str, dict[str, tuple[SideName, int]]] = {}
        self._chat_rate_limits: dict[tuple[str, str], deque[float]] = {}
        self._shutting_down: bool = False

    def _connected_user_ids(self, code: str) -> set[str]:
        conns = self._connections.get(code.upper(), set())
        result: set[str] = set()
        for ws in conns:
            uid = self._ws_users.get(ws)
            if uid:
                result.add(uid)
        return result

    def is_user_connected(self, code: str, user_id: str) -> bool:
        return user_id in self._connected_user_ids(code)

    @staticmethod
    def _get_seated_players(
        state: MatchState,
    ) -> list[tuple[SideName, int | None, MatchPlayerInfo]]:
        seated: list[tuple[SideName, int | None, MatchPlayerInfo]] = []
        for side_key in ("blue", "red"):
            s_key: SideName = side_key  # type: ignore[assignment]
            side_obj = state.sides[s_key]
            if state.format == "3v3" and side_obj.members:
                for member in side_obj.members:
                    if member.player is not None:
                        seated.append((s_key, member.slot_index, member.player))
            elif side_obj.player is not None:
                seated.append((s_key, None, side_obj.player))
        return seated

    def _find_disconnected_players(
        self, code: str, state: MatchState
    ) -> tuple[list[SideName], list[DisconnectedPlayerInfo]]:
        online_ids = self._connected_user_ids(code)
        disc_players: list[DisconnectedPlayerInfo] = []
        disc_sides: list[SideName] = []
        for side_key, member_idx, player in self._get_seated_players(state):
            if player.user_id not in online_ids:
                disc_players.append(
                    DisconnectedPlayerInfo(
                        side=side_key,
                        user_id=player.user_id,
                        display_name=player.display_name,
                        member_index=member_idx,
                    )
                )
                if side_key not in disc_sides:
                    disc_sides.append(side_key)
        return (disc_sides, disc_players)

    async def find_active_match_for_user(
        self, db: AsyncSession, user_id: str
    ) -> ActiveMatchInfo | None:
        if not user_id:
            return None
        stmt = (
            select(Match)
            .where(
                Match.status.in_(("drafting", "weapon_phase", "scoring", "between_games")),
                or_(
                    Match.blue_user_id == user_id,
                    Match.red_user_id == user_id,
                    Match.participant_user_ids.contains(f",{user_id},"),
                ),
            )
            .order_by(Match.created_at.desc())
            .limit(20)
        )
        res = await db.execute(stmt)
        for row in res.scalars().all():
            try:
                state = MatchState.model_validate(row.state_json)
            except Exception:
                continue
            if state.status not in ("drafting", "weapon_phase", "scoring", "between_games"):
                continue
            seated = self._get_seated_players(state)
            if not any(player.user_id == user_id for _, _, player in seated):
                continue
            return ActiveMatchInfo(
                code=row.code,
                format=state.format,
                status=state.status,
                paused=bool(state.paused),
                ruleset_name=row.ruleset_name,
                is_connected=self.is_user_connected(row.code, user_id),
            )
        return None

    def _sync_online_flags(self, code: str, state: MatchState) -> tuple[MatchState, bool]:
        online_ids = self._connected_user_ids(code)
        changed = False
        next_state = state.model_copy(deep=True)
        for side_key in ("blue", "red"):
            side_obj = next_state.sides[side_key]  # type: ignore[index]
            if next_state.format == "3v3" and side_obj.members:
                for member in side_obj.members:
                    m_online = bool(member.player and member.player.user_id in online_ids)
                    if member.online != m_online:
                        member.online = m_online
                        changed = True
                is_online = side_obj.members[0].online
            else:
                is_online = bool(side_obj.player and side_obj.player.user_id in online_ids)
            if side_obj.online != is_online:
                side_obj.online = is_online
                changed = True
        return (next_state, changed)

    def bind_session_factory(self, factory: async_sessionmaker[AsyncSession]) -> None:
        self.cancel_all_timers()
        self._connections.clear()
        self._ws_users.clear()
        self._locks.clear()
        self._session_factory = factory
        self._server_epoch = uuid4().hex
        self._state_versions.clear()
        self._room_meta.clear()
        self._team_chats.clear()
        self._room_team_users.clear()
        self._room_member_indices.clear()
        self._chat_rate_limits.clear()
        self._shutting_down = False

    async def shutdown(self) -> None:
        self._shutting_down = True
        self.cancel_all_timers()
        self._team_chats.clear()
        self._room_team_users.clear()
        self._room_member_indices.clear()
        self._chat_rate_limits.clear()
        for lock in list(self._locks.values()):
            async with lock:
                pass

    def _sync_room_team_users(self, code: str, state: MatchState) -> None:
        code = code.upper()
        if state.format != "3v3" or state.status == "finished":
            self._room_team_users.pop(code, None)
            self._room_member_indices.pop(code, None)
            return
        team_users: dict[SideName, set[str]] = {"blue": set(), "red": set()}
        member_indices: dict[str, tuple[SideName, int]] = {}
        for side_key in ("blue", "red"):
            s_obj = state.sides[side_key]  # type: ignore[index]
            for member in s_obj.members:
                if member.player:
                    uid = member.player.user_id
                    team_users[side_key].add(uid)  # type: ignore[index]
                    member_indices[uid] = (side_key, member.slot_index)  # type: ignore[assignment]
        self._room_team_users[code] = team_users
        self._room_member_indices[code] = member_indices

    def _has_room_chat_state(self, code: str) -> bool:
        code = code.upper()
        return (
            (code, "blue") in self._team_chats
            or (code, "red") in self._team_chats
            or code in self._room_team_users
            or code in self._room_member_indices
            or any(c == code for c, _ in self._chat_rate_limits)
        )

    async def _send_to_sockets(
        self, code: str, sockets: list[WebSocket], payload: dict[str, Any]
    ) -> None:
        if not sockets:
            return

        async def _send_one(ws: WebSocket) -> WebSocket | None:
            try:
                await asyncio.wait_for(ws.send_json(payload), timeout=5.0)
                return None
            except Exception:
                return ws

        results = await asyncio.gather(*(_send_one(ws) for ws in sockets))
        for dead_ws in results:
            if dead_ws is not None:
                self.disconnect(code, dead_ws)

    async def clear_room_team_chat(self, code: str, *, notify: bool = True) -> None:
        code = code.upper()
        self._team_chats.pop((code, "blue"), None)
        self._team_chats.pop((code, "red"), None)
        self._room_team_users.pop(code, None)
        self._room_member_indices.pop(code, None)
        stale_keys = [key for key in self._chat_rate_limits if key[0] == code]
        for key in stale_keys:
            self._chat_rate_limits.pop(key, None)
        if notify:
            conns = list(self._connections.get(code, set()))
            if conns:
                await self._send_to_sockets(code, conns, {"type": "team_chat:cleared"})

    def get_team_chat_history_payload(
        self, code: str, state: MatchState, user_id: str | None
    ) -> dict[str, Any] | None:
        if state.format != "3v3" or state.status == "finished" or not user_id:
            return None
        code = code.upper()
        for side_key in ("blue", "red"):
            s_obj = state.sides[side_key]  # type: ignore[index]
            if any(m.player and m.player.user_id == user_id for m in s_obj.members):
                history = list(self._team_chats.get((code, side_key), ()))  # type: ignore[arg-type]
                return {
                    "type": "team_chat:history",
                    "side": side_key,
                    "messages": history,
                }
        return None

    async def handle_team_chat(
        self, code: str, user: User, raw_content: Any
    ) -> dict[str, Any]:
        code = code.upper()
        meta = self._room_meta.get(code)
        if meta is None or (meta[1] == "3v3" and meta[0] != "finished" and code not in self._room_member_indices):
            if not self._session_factory:
                raise RuntimeError("RoomManager session factory not bound.")
            async with self._session_factory() as db:
                match = await self._load_match_model(db, code)
                if not match:
                    raise AppError(
                        404,
                        "NOT_FOUND",
                        "Không tìm thấy phòng đấu.",
                        error_key="error.match.notFound",
                    )
                loaded = MatchState.model_validate(match.state_json)
                self._room_meta[code] = (loaded.status, loaded.format)
                self._sync_room_team_users(code, loaded)
                meta = self._room_meta[code]

        room_status, room_format = meta
        if room_format != "3v3":
            raise AppError(
                400,
                "TEAM_CHAT_3V3_ONLY",
                "Chat nội bộ đội chỉ hỗ trợ trong thể thức 3v3.",
                error_key="error.match.teamChat3v3Only",
            )
        if room_status == "finished":
            raise AppError(
                400,
                "TEAM_CHAT_FINISHED",
                "Trận đấu đã kết thúc — chat nội bộ đã được đóng và dọn dẹp.",
                error_key="error.match.teamChatFinished",
            )

        member_info = self._room_member_indices.get(code, {}).get(user.id)
        if member_info is None:
            raise AppError(
                403,
                "FORBIDDEN",
                "Chỉ thành viên đang ngồi ghế trong đội mới có thể dùng chat nội bộ.",
                error_key="error.match.teamChatMembersOnly",
            )
        side, member_index = member_info

        if not isinstance(raw_content, str):
            raise AppError(
                400,
                "TEAM_CHAT_EMPTY",
                "Nội dung tin nhắn không được để trống.",
                error_key="error.match.teamChatEmpty",
            )
        content = raw_content.strip()
        if not content:
            raise AppError(
                400,
                "TEAM_CHAT_EMPTY",
                "Nội dung tin nhắn không được để trống.",
                error_key="error.match.teamChatEmpty",
            )
        if len(content) > self.TEAM_CHAT_MAX_LENGTH:
            raise AppError(
                400,
                "TEAM_CHAT_TOO_LONG",
                f"Tin nhắn quá dài (tối đa {self.TEAM_CHAT_MAX_LENGTH} ký tự).",
                error_key="error.match.teamChatTooLong",
                params={"max": self.TEAM_CHAT_MAX_LENGTH},
            )

        now_mono = time.monotonic()
        rate_key = (code, user.id)
        bucket = self._chat_rate_limits.setdefault(rate_key, deque())
        cutoff = now_mono - self.TEAM_CHAT_RATE_WINDOW_SECONDS
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.TEAM_CHAT_RATE_MAX_MESSAGES:
            raise AppError(
                429,
                "TEAM_CHAT_RATE_LIMITED",
                "Bạn gửi tin quá nhanh. Vui lòng chậm lại một chút.",
                error_key="error.match.teamChatRateLimited",
            )
        bucket.append(now_mono)

        msg: dict[str, Any] = {
            "id": uuid4().hex,
            "side": side,
            "senderUserId": user.id,
            "senderName": user.display_name,
            "senderAvatarUrl": resolve_avatar_url(user.uid, user.avatar),
            "senderMemberIndex": member_index,
            "content": content,
            "createdAt": draft_engine.utc_now().isoformat(),
        }
        ring = self._team_chats.setdefault(
            (code, side), deque(maxlen=self.TEAM_CHAT_MAX_MESSAGES)
        )
        ring.append(msg)

        team_user_ids = self._room_team_users.get(code, {}).get(side, set())
        targets = [
            ws
            for ws in self._connections.get(code, set())
            if self._ws_users.get(ws) in team_user_ids
        ]
        await self._send_to_sockets(
            code,
            targets,
            {"type": "team_chat:message", "message": msg},
        )
        return msg

    def get_room_meta(self, code: str) -> tuple[str, int]:
        return (self._server_epoch, self._state_versions.get(code.upper(), 0))

    def _with_live_presence(self, code: str, state: MatchState) -> MatchState:
        online_ids = self._connected_user_ids(code)
        if state.format == "3v3":
            changed = False
            next_state = state.model_copy(deep=True)
            for side_key in ("blue", "red"):
                side_obj = next_state.sides[side_key]  # type: ignore[index]
                if side_obj.members:
                    for member in side_obj.members:
                        m_online = bool(member.player and member.player.user_id in online_ids)
                        if member.online != m_online:
                            member.online = m_online
                            changed = True
                    cap_online = side_obj.members[0].online
                    if side_obj.online != cap_online:
                        side_obj.online = cap_online
                        changed = True
                else:
                    is_online = bool(side_obj.player and side_obj.player.user_id in online_ids)
                    if side_obj.online != is_online:
                        side_obj.online = is_online
                        changed = True
            return next_state if changed else state

        blue_online = bool(state.sides["blue"].player and state.sides["blue"].player.user_id in online_ids)
        red_online = bool(state.sides["red"].player and state.sides["red"].player.user_id in online_ids)
        if state.sides["blue"].online == blue_online and state.sides["red"].online == red_online:
            return state
        next_state = state.model_copy(deep=True)
        next_state.sides["blue"].online = blue_online
        next_state.sides["red"].online = red_online
        return next_state

    def build_state_envelope(
        self,
        code: str,
        state: MatchState,
        notice: dict[str, Any] | None = None,
        *,
        state_version: int | None = None,
    ) -> dict[str, Any]:
        epoch, current_version = self.get_room_meta(code)
        version = current_version if state_version is None else state_version
        live_state = self._with_live_presence(code, state)
        payload: dict[str, Any] = {
            "type": "match:state",
            "state": live_state.model_dump(by_alias=True),
            "serverNow": draft_engine.utc_now().isoformat(),
            "serverEpoch": epoch,
            "stateVersion": version,
        }
        if notice:
            payload["notice"] = notice
        return payload

    def _cancel_phase_timer(self, code: str) -> None:
        entry = self._phase_timers.pop(code.upper(), None)
        if entry is None:
            return
        _, task = entry
        if not task.done():
            task.cancel()

    def cancel_all_timers(self) -> None:
        for _, task in self._phase_timers.values():
            if not task.done():
                task.cancel()
        self._phase_timers.clear()

    @staticmethod
    def _format_limit_label(seconds: int) -> str:
        m, s = divmod(max(0, seconds), 60)
        return f"-{m}:{s:02d}"

    def _forfeit_notice(self, pre_forfeit_state: MatchState) -> dict[str, Any]:
        step = draft_engine.get_current_step(pre_forfeit_state)
        loser_side = step.side if step else None
        loser_label = self._side_label(pre_forfeit_state, loser_side)
        limit_label = self._format_limit_label(pre_forfeit_state.ruleset.max_overtime_seconds)
        return {
            "tone": "error",
            "key": "match.notice.forfeitTimeout",
            "params": {**self._side_params(pre_forfeit_state, loser_side), "limit": limit_label},
            "message": f"{loser_label} đã âm thời gian vượt giới hạn ({limit_label}) — bị xử thua!",
        }

    def _sync_phase_timer(self, code: str, state: MatchState) -> None:
        code = code.upper()
        timer_key: str | None = None
        forfeit_at: datetime | None = None

        if state.paused:
            self._cancel_phase_timer(code)
            return self._with_live_presence(code, state)

        if state.status == "weapon_phase" and state.turn_deadline_at:
            timer_key = f"weapon:{state.turn_deadline_at}"
        elif state.status == "drafting" and state.turn_deadline_at:
            forfeit_at = draft_engine.get_draft_forfeit_deadline(state)
            if forfeit_at is not None:
                timer_key = f"draft:{state.current_step_index}:{state.turn_deadline_at}:{forfeit_at.isoformat()}"

        if timer_key is None:
            self._cancel_phase_timer(code)
            return

        existing = self._phase_timers.get(code)
        if existing is not None and existing[0] == timer_key and not existing[1].done():
            return

        self._cancel_phase_timer(code)
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return

        if state.paused:
            self._cancel_phase_timer(code)
            return self._with_live_presence(code, state)

        if state.status == "weapon_phase" and state.turn_deadline_at:
            task = asyncio.create_task(
                self._weapon_phase_timeout_worker(code, state.turn_deadline_at, timer_key)
            )
        elif state.status == "drafting" and state.turn_deadline_at and forfeit_at is not None:
            task = asyncio.create_task(
                self._draft_forfeit_timeout_worker(
                    code,
                    state.current_step_index,
                    state.turn_deadline_at,
                    forfeit_at,
                    timer_key,
                )
            )
        else:
            return
        self._phase_timers[code] = (timer_key, task)

    async def _weapon_phase_timeout_worker(
        self, code: str, expected_deadline: str, timer_key: str
    ) -> None:
        try:
            deadline = datetime.fromisoformat(expected_deadline)
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            while True:
                remaining = (deadline - draft_engine.utc_now()).total_seconds()
                if remaining <= 0:
                    break
                await asyncio.sleep(remaining + 0.02)
            await self.trigger_weapon_phase_timeout(
                code, expected_deadline=expected_deadline, expected_timer_key=timer_key
            )
        except asyncio.CancelledError:
            return
        except Exception:
            return

    async def _draft_forfeit_timeout_worker(
        self,
        code: str,
        expected_step_index: int,
        expected_deadline: str,
        forfeit_at: datetime,
        timer_key: str,
    ) -> None:
        try:
            while True:
                remaining = (forfeit_at - draft_engine.utc_now()).total_seconds()
                if remaining <= 0:
                    break
                await asyncio.sleep(remaining + 0.02)
            await self.trigger_draft_forfeit_timeout(
                code,
                expected_step_index=expected_step_index,
                expected_deadline=expected_deadline,
                expected_timer_key=timer_key,
            )
        except asyncio.CancelledError:
            return
        except Exception:
            return

    async def trigger_weapon_phase_timeout(
        self,
        code: str,
        expected_deadline: str | None = None,
        expected_timer_key: str | None = None,
    ) -> MatchState | None:
        if not self._session_factory:
            return None
        code = code.upper()
        lock = self._get_lock(code)
        next_state: MatchState | None = None
        next_version: int | None = None

        async with lock:
            if self._shutting_down:
                return
            async with self._session_factory() as db:
                match = await self._load_match_model(db, code)
                if not match:
                    return None
                state = MatchState.model_validate(match.state_json)
                if state.status != "weapon_phase" or not state.turn_deadline_at:
                    return None
                if expected_deadline is not None and state.turn_deadline_at != expected_deadline:
                    return None
                if not draft_engine.is_deadline_expired(state.turn_deadline_at):
                    return None
                next_state = draft_engine.auto_handle_timeout(state)
                if next_state is None:
                    return None
                next_version = await self._save_match_state(db, match, next_state)
                timer_entry = self._phase_timers.get(code)
                target_key = expected_timer_key or f"weapon:{state.turn_deadline_at}"
                if timer_entry is not None and timer_entry[0] == target_key:
                    self._phase_timers.pop(code, None)

        if next_state is not None:
            await self.broadcast_state(
                code,
                next_state,
                notice=self.AUTO_LOCK_NOTICE,
                state_version=next_version,
            )
        return next_state

    async def trigger_draft_forfeit_timeout(
        self,
        code: str,
        expected_step_index: int | None = None,
        expected_deadline: str | None = None,
        expected_timer_key: str | None = None,
    ) -> MatchState | None:
        if not self._session_factory:
            return None
        code = code.upper()
        lock = self._get_lock(code)
        next_state: MatchState | None = None
        next_version: int | None = None
        notice: dict[str, Any] | None = None

        async with lock:
            if self._shutting_down:
                return
            async with self._session_factory() as db:
                match = await self._load_match_model(db, code)
                if not match:
                    return None
                state = MatchState.model_validate(match.state_json)
                if state.status != "drafting" or not state.turn_deadline_at:
                    return None
                if expected_step_index is not None and state.current_step_index != expected_step_index:
                    return None
                if expected_deadline is not None and state.turn_deadline_at != expected_deadline:
                    return None
                if not draft_engine.is_draft_forfeit_expired(state):
                    return None
                notice = self._forfeit_notice(state)
                next_state = draft_engine.forfeit_draft_timeout(state)
                if next_state is None:
                    return None
                next_version = await self._save_match_state(db, match, next_state)
                timer_entry = self._phase_timers.get(code)
                if timer_entry is not None and (
                    expected_timer_key is None or timer_entry[0] == expected_timer_key
                ):
                    self._phase_timers.pop(code, None)

        if next_state is not None:
            await self.broadcast_state(
                code,
                next_state,
                notice=notice,
                state_version=next_version,
            )
        return next_state

    def _get_lock(self, code: str) -> asyncio.Lock:
        code = code.upper()
        if code not in self._locks:
            self._locks[code] = asyncio.Lock()
        return self._locks[code]

    async def match_exists(self, db: AsyncSession, code: str) -> bool:
        res = await db.execute(select(Match.id).where(Match.code == code.upper()))
        return res.scalar_one_or_none() is not None

    async def connect(self, code: str, ws: WebSocket) -> None:
        code = code.upper()
        await ws.accept()
        self._connections.setdefault(code, set()).add(ws)

    async def _catchup_timeout_locked(
        self,
        db: AsyncSession,
        match: Match,
        state: MatchState,
    ) -> tuple[MatchState, dict[str, Any] | None]:
        code = match.code.upper()
        if (
            not state.paused
            and state.status == "weapon_phase"
            and state.turn_deadline_at
            and draft_engine.is_deadline_expired(state.turn_deadline_at)
        ):
            timed_out = draft_engine.auto_handle_timeout(state)
            if timed_out is not None:
                await self._save_match_state(db, match, timed_out)
                self._cancel_phase_timer(code)
                return (timed_out, self.AUTO_LOCK_NOTICE)
        elif not state.paused and state.status == "drafting" and draft_engine.is_draft_forfeit_expired(state):
            forfeit_msg = self._forfeit_notice(state)
            forfeited = draft_engine.forfeit_draft_timeout(state)
            if forfeited is not None:
                await self._save_match_state(db, match, forfeited)
                self._cancel_phase_timer(code)
                return (forfeited, forfeit_msg)
        self._sync_phase_timer(code, state)
        return (state, None)

    async def connect_and_get_state(
        self,
        code: str,
        ws: WebSocket,
        user_id: str | None = None,
    ) -> tuple[MatchState, int, dict[str, Any] | None, bool] | None:
        if not self._session_factory:
            raise RuntimeError("RoomManager session factory not bound.")
        code = code.upper()
        lock = self._get_lock(code)
        async with lock:
            if self._shutting_down:
                return
            async with self._session_factory() as db:
                match = await self._load_match_model(db, code)
                if not match:
                    return None
                self._connections.setdefault(code, set()).add(ws)
                self._ws_users[ws] = user_id
                state = MatchState.model_validate(match.state_json)
                state, catchup_notice = await self._catchup_timeout_locked(db, match, state)
                self._room_meta[code] = (state.status, state.format)
                self._sync_room_team_users(code, state)
                is_seated_connect = bool(
                    user_id
                    and any(p.user_id == user_id for _, _, p in self._get_seated_players(state))
                )

                pause_changed = False
                resumed_notice: dict[str, Any] | None = None
                if (
                    state.status in ("drafting", "weapon_phase")
                    and state.paused
                    and state.paused_reason == "player_disconnected"
                    and len(self._get_seated_players(state)) > 0
                ):
                    disconnected_sides, disconnected_players = self._find_disconnected_players(
                        code, state
                    )
                    if not disconnected_players:
                        now = draft_engine.utc_now()
                        if state.paused_remaining_seconds is not None:
                            restored = (
                                max(1.0, state.paused_remaining_seconds)
                                if state.status == "weapon_phase"
                                else state.paused_remaining_seconds
                            )
                            state.turn_deadline_at = (
                                now + timedelta(seconds=restored)
                            ).isoformat()
                        state.paused = False
                        state.paused_reason = None
                        state.paused_disconnected_sides = []
                        state.paused_disconnected_players = []
                        state.paused_remaining_seconds = None
                        pause_changed = True
                        resumed_notice = {
                            "tone": "info",
                            "key": "match.notice.resumedReconnect",
                            "message": "Người chơi đã kết nối lại — trận đấu tiếp tục.",
                        }
                        self._sync_phase_timer(code, state)
                    elif (
                        state.paused_disconnected_sides != disconnected_sides
                        or state.paused_disconnected_players != disconnected_players
                    ):
                        state.paused_disconnected_sides = disconnected_sides
                        state.paused_disconnected_players = disconnected_players
                        pause_changed = True

                if pause_changed:
                    version = await self._save_match_state(db, match, state)
                else:
                    version = self._state_versions.get(code, 0)
                notice = resumed_notice or catchup_notice
                should_broadcast = pause_changed or (catchup_notice is not None) or is_seated_connect
                return (state, version, notice, should_broadcast)

    def disconnect(self, code: str, ws: WebSocket) -> str | None:
        code = code.upper()
        user_id = self._ws_users.pop(ws, None)
        conns = self._connections.get(code)
        if conns:
            conns.discard(ws)
            if not conns:
                self._connections.pop(code, None)
        return user_id

    async def disconnect_and_notify(self, code: str, ws: WebSocket) -> None:
        code = code.upper()
        user_id = self.disconnect(code, ws)
        if self._shutting_down or not self._session_factory or not user_id:
            return
        # If the user still has another tab/connection open in this room, nothing changed
        if user_id in self._connected_user_ids(code):
            return
        meta = self._room_meta.get(code)
        if meta is not None:
            room_status, room_format = meta
            has_remaining = bool(self._connections.get(code))
            if room_status not in ("drafting", "weapon_phase") and (
                not has_remaining or room_format != "3v3"
            ):
                return
        lock = self._get_lock(code)
        next_state: MatchState | None = None
        next_version: int | None = None
        notice: dict[str, Any] | None = None

        async with lock:
            if self._shutting_down:
                return
            async with self._session_factory() as db:
                match = await self._load_match_model(db, code)
                if not match:
                    return
                state = MatchState.model_validate(match.state_json)
                seated_players = self._get_seated_players(state)
                is_seated = any(p.user_id == user_id for _, _, p in seated_players)
                if not is_seated:
                    return

                pause_changed = False
                if state.status in ("drafting", "weapon_phase") and len(seated_players) > 0:
                    disconnected_sides, disconnected_players = self._find_disconnected_players(
                        code, state
                    )
                    if disconnected_players and not state.paused:
                        remaining: float | None = None
                        if state.turn_deadline_at:
                            try:
                                dl = datetime.fromisoformat(state.turn_deadline_at)
                                if dl.tzinfo is None:
                                    dl = dl.replace(tzinfo=timezone.utc)
                                remaining = (dl - draft_engine.utc_now()).total_seconds()
                            except ValueError:
                                remaining = None
                        state.paused = True
                        state.paused_reason = "player_disconnected"
                        state.paused_disconnected_sides = disconnected_sides
                        state.paused_disconnected_players = disconnected_players
                        state.paused_remaining_seconds = remaining
                        state.turn_deadline_at = None
                        self._cancel_phase_timer(code)
                        pause_changed = True
                        notice = {
                            "tone": "warning",
                            "key": "match.notice.pausedDisconnect",
                            "message": "Tạm dừng — người chơi bị ngắt kết nối.",
                        }
                    elif disconnected_players and state.paused and (
                        state.paused_disconnected_sides != disconnected_sides
                        or state.paused_disconnected_players != disconnected_players
                    ):
                        state.paused_disconnected_sides = disconnected_sides
                        state.paused_disconnected_players = disconnected_players
                        pause_changed = True

                if pause_changed:
                    next_version = await self._save_match_state(db, match, state)
                    next_state = state
                elif state.format == "3v3":
                    next_state = state
                    next_version = self._state_versions.get(code, 0)

        if next_state is not None and self._connections.get(code):
            await self.broadcast_state(
                code,
                next_state,
                notice=notice,
                state_version=next_version,
            )

    async def broadcast_state(
        self,
        code: str,
        state: MatchState,
        notice: dict[str, Any] | None = None,
        *,
        state_version: int | None = None,
        exclude: WebSocket | None = None,
    ) -> None:
        code = code.upper()
        conns = [ws for ws in self._connections.get(code, set()) if ws is not exclude]
        if conns:
            payload = self.build_state_envelope(code, state, notice, state_version=state_version)
            await self._send_to_sockets(code, conns, payload)
        if state.status == "finished" and self._has_room_chat_state(code):
            await self.clear_room_team_chat(code, notify=True)

    @staticmethod
    def _side_label(state: MatchState, side: SideName | None) -> str:
        if side is None:
            return "Người chơi"
        player = state.sides[side].player
        base = "Đội Xanh" if side == "blue" else "Đội Đỏ"
        return f"{base} ({player.display_name})" if player else base

    @staticmethod
    def _side_params(state: MatchState, side: SideName | None) -> dict[str, str]:
        if side is None:
            return {"side": "", "playerName": ""}
        player = state.sides[side].player
        return {"side": side, "playerName": player.display_name if player else ""}

    async def _load_match_model(self, db: AsyncSession, code: str) -> Match | None:
        res = await db.execute(select(Match).where(Match.code == code.upper()))
        return res.scalar_one_or_none()

    async def _load_user_inventory(self, db: AsyncSession, user_id: str) -> dict[str, dict[str, Any]]:
        res = await db.execute(select(UserCharacter).where(UserCharacter.user_id == user_id))
        rows = res.scalars().all()
        raw = {
            row.character_slug: {"constellation": row.constellation, "level": row.level}
            for row in rows
        }
        return normalize_traveler_inventory_dict(raw)

    async def _save_match_state(self, db: AsyncSession, match: Match, state: MatchState) -> int:
        match.status = state.status
        match.blue_user_id = state.sides["blue"].player.user_id if state.sides["blue"].player else None
        match.red_user_id = state.sides["red"].player.user_id if state.sides["red"].player else None
        participant_ids: set[str] = set()
        if state.host_user_id:
            participant_ids.add(state.host_user_id)
        for s_key in ("blue", "red"):
            s_obj = state.sides[s_key]  # type: ignore[index]
            if state.format == "3v3" and s_obj.members:
                for member in s_obj.members:
                    if member.player:
                        participant_ids.add(member.player.user_id)
            elif s_obj.player:
                participant_ids.add(s_obj.player.user_id)
        match.participant_user_ids = (
            "," + ",".join(sorted(participant_ids)) + "," if participant_ids else None
        )
        match.winner_side = state.winner_side
        match.state_json = state.model_dump(by_alias=True)
        if state.finished_at and not match.finished_at:
            match.finished_at = datetime.fromisoformat(state.finished_at)
        await db.commit()
        code = match.code.upper()
        self._room_meta[code] = (state.status, state.format)
        self._sync_room_team_users(code, state)
        next_version = self._state_versions.get(code, 0) + 1
        self._state_versions[code] = next_version
        return next_version

    async def get_state(self, db: AsyncSession, code: str) -> MatchState | None:
        match = await self._load_match_model(db, code)
        if not match:
            return None
        state = MatchState.model_validate(match.state_json)
        if state.paused:
            self._cancel_phase_timer(code)
            return self._with_live_presence(code, state)

        if state.status == "weapon_phase" and state.turn_deadline_at:
            if draft_engine.is_deadline_expired(state.turn_deadline_at) and self._session_factory:
                updated = await self.trigger_weapon_phase_timeout(
                    code, expected_deadline=state.turn_deadline_at
                )
                if updated is not None:
                    return updated
            else:
                self._sync_phase_timer(code, state)
        elif state.status == "drafting" and draft_engine.get_draft_forfeit_deadline(state) is not None:
            if draft_engine.is_draft_forfeit_expired(state) and self._session_factory:
                updated = await self.trigger_draft_forfeit_timeout(
                    code,
                    expected_step_index=state.current_step_index,
                    expected_deadline=state.turn_deadline_at,
                )
                if updated is not None:
                    return updated
            else:
                self._sync_phase_timer(code, state)
        return state

    async def handle_action(
        self,
        code: str,
        user: User,
        payload: dict[str, Any],
    ) -> MatchState:
        if not self._session_factory:
            raise RuntimeError("RoomManager session factory not bound.")

        code = code.upper()
        lock = self._get_lock(code)
        action = payload.get("action")
        notice: dict[str, Any] | None = None
        expired_state: MatchState | None = None
        expired_version: int | None = None
        expired_notice: dict[str, Any] | None = None
        broadcast_version: int | None = None
        auto_lock_notice = self.AUTO_LOCK_NOTICE

        try:
            async with lock:
                async with self._session_factory() as db:
                    match = await self._load_match_model(db, code)
                    if not match:
                        raise AppError(
                            404,
                            "MATCH_NOT_FOUND",
                            "Không tìm thấy phòng đấu.",
                            error_key="error.match.notFound",
                        )

                    state = MatchState.model_validate(match.state_json)

                    if (
                        not state.paused
                        and state.status == "weapon_phase"
                        and state.turn_deadline_at
                        and draft_engine.is_deadline_expired(state.turn_deadline_at)
                    ):
                        timed_out = draft_engine.auto_handle_timeout(state)
                        if timed_out is not None:
                            expired_version = await self._save_match_state(db, match, timed_out)
                            self._cancel_phase_timer(code)
                            state = timed_out
                            expired_state = timed_out
                            expired_notice = auto_lock_notice
                    elif not state.paused and state.status == "drafting" and draft_engine.is_draft_forfeit_expired(state):
                        forfeit_msg = self._forfeit_notice(state)
                        forfeited = draft_engine.forfeit_draft_timeout(state)
                        if forfeited is not None:
                            expired_version = await self._save_match_state(db, match, forfeited)
                            self._cancel_phase_timer(code)
                            state = forfeited
                            expired_state = forfeited
                            expired_notice = forfeit_msg

                    if state.paused and (
                        (state.status == "drafting" and action in ("draft_pick_or_ban", "draft_hover"))
                        or (
                            state.status == "weapon_phase"
                            and action
                            in (
                                "lock_weapons",
                                "set_weapon",
                                "set_character_custom_cost",
                                "reorder_lineup",
                                "swap_3v3_rooms",
                                "use_signora",
                            )
                        )
                    ):
                        raise AppError(
                            409,
                            "MATCH_PAUSED",
                            "Trận đấu đang tạm dừng do người chơi bị ngắt kết nối.",
                            error_key="error.match.paused",
                        )

                    if expired_state is not None and (
                        (expired_notice == auto_lock_notice and action == "lock_weapons")
                        or (
                            expired_notice != auto_lock_notice
                            and action
                            in (
                                "draft_pick_or_ban",
                                "draft_hover",
                                "undo_draft_step",
                                "request_undo",
                                "respond_undo",
                                "cancel_undo_request",
                            )
                        )
                    ):
                        next_state = state
                        notice = expired_notice
                        broadcast_version = expired_version
                    else:
                        if action == "select_side":
                            raw_side = payload.get("side")
                            side: SideName | None = raw_side if raw_side in ("blue", "red") else None
                            if raw_side is not None and raw_side not in ("blue", "red"):
                                raise AppError(
                                    400,
                                    "INVALID_SIDE",
                                    "Bên chọn phải là Xanh (blue) hoặc Đỏ (red).",
                                    error_key="error.match.invalidSide",
                                )
                            raw_member_idx = payload.get("memberIndex")
                            member_index: int | None = None
                            if raw_member_idx is not None:
                                if isinstance(raw_member_idx, bool) or not isinstance(raw_member_idx, int):
                                    raise AppError(
                                        400,
                                        "INVALID_SEAT",
                                        "Vị trí ghế không hợp lệ.",
                                        error_key="error.match.invalidSeat",
                                    )
                                member_index = raw_member_idx
                            inv = await self._load_user_inventory(db, user.id)
                            user_avatar_url = resolve_avatar_url(user.uid, user.avatar)
                            next_state = draft_engine.select_side(
                                state,
                                user_id=user.id,
                                uid=user.uid,
                                display_name=user.display_name,
                                owned_characters=inv,
                                side=side,
                                avatar_url=user_avatar_url,
                                member_index=member_index,
                            )
                        elif action == "refresh_inventory":
                            inv = await self._load_user_inventory(db, user.id)
                            user_avatar_url = resolve_avatar_url(user.uid, user.avatar)
                            next_state = draft_engine.refresh_side_inventory(
                                state,
                                user_id=user.id,
                                owned_characters=inv,
                                avatar_url=user_avatar_url,
                                sync_avatar=True,
                            )
                        elif action == "set_ready":
                            # Tải lại kho mới nhất trước khi sẵn sàng
                            inv = await self._load_user_inventory(db, user.id)
                            user_avatar_url = resolve_avatar_url(user.uid, user.avatar)
                            synced = draft_engine.refresh_side_inventory(
                                state,
                                user_id=user.id,
                                owned_characters=inv,
                                avatar_url=user_avatar_url,
                                sync_avatar=True,
                            )
                            next_state = draft_engine.set_ready(
                                synced, user_id=user.id, ready=bool(payload.get("ready"))
                            )
                            if state.status == "between_games" and next_state.status == "drafting":
                                notice = {
                                    "tone": "success",
                                    "key": "match.notice.gameStarted",
                                    "params": {
                                        "currentGame": next_state.current_game,
                                        "maxGames": next_state.max_games,
                                    },
                                    "message": f"Bắt đầu Ván {next_state.current_game}/{next_state.max_games}!",
                                }
                        elif action == "choose_next_side":
                            raw_side = payload.get("side")
                            if raw_side not in ("blue", "red"):
                                raise AppError(
                                    400,
                                    "INVALID_SIDE",
                                    "Bên chọn phải là Xanh (blue) hoặc Đỏ (red).",
                                    error_key="error.match.invalidSide",
                                )
                            next_state = draft_engine.choose_next_side(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                side=raw_side,
                            )
                            side_text = "Bên Xanh (Đi trước)" if raw_side == "blue" else "Bên Đỏ (Đi sau)"
                            notice = {
                                "tone": "info",
                                "key": "match.notice.sideChosen",
                                "params": {
                                    "actorName": user.display_name,
                                    "side": raw_side,
                                    "nextGame": state.current_game + 1,
                                },
                                "message": f"{user.display_name} đã chọn {side_text} cho Ván {state.current_game + 1}.",
                            }
                        elif action == "draft_hover":
                            raw_slug = payload.get("characterSlug")
                            slug = raw_slug if isinstance(raw_slug, str) and raw_slug else None
                            next_state = draft_engine.set_draft_hover(
                                state,
                                user_id=user.id,
                                character_slug=slug,
                            )
                        elif action == "draft_pick_or_ban":
                            next_state = draft_engine.apply_draft_action(
                                state,
                                user_id=user.id,
                                character_slug=payload.get("characterSlug"),
                                use_supachai=bool(payload.get("useSupachai", False)),
                            )
                            if bool(payload.get("useSupachai", False)):
                                actor_side = draft_engine._find_user_side(state, user.id)
                                notice = {
                                    "tone": "info",
                                    "key": "match.notice.supachaiUsed",
                                    "params": self._side_params(next_state, actor_side),
                                    "message": f"{self._side_label(next_state, actor_side)} đã kích hoạt Supachai để chọn lại 1 nhân vật đặc biệt.",
                                }
                        elif action == "undo_draft_step":
                            next_state = draft_engine.undo_draft_step(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                            )
                            actor_side_for_undo = draft_engine._find_user_side(state, user.id)
                            actor_label = (
                                "Admin"
                                if user.role == "admin"
                                else self._side_label(state, actor_side_for_undo)
                            )
                            notice = (
                                {
                                    "tone": "info",
                                    "key": "match.notice.undoAdmin",
                                    "message": "Admin đã lùi lại 1 lượt.",
                                }
                                if user.role == "admin"
                                else {
                                    "tone": "info",
                                    "key": "match.notice.undoPlayer",
                                    "params": self._side_params(state, actor_side_for_undo),
                                    "message": f"{actor_label} đã lùi lại lượt trước.",
                                }
                            )
                        elif action == "request_undo":
                            next_state = draft_engine.request_undo(state, user_id=user.id)
                            req_side = next_state.undo_request.requester_side if next_state.undo_request else None
                            notice = {
                                "tone": "info",
                                "key": "match.notice.undoRequested",
                                "params": self._side_params(next_state, req_side),
                                "message": f"{self._side_label(next_state, req_side)} xin lùi lại hành động vừa rồi.",
                            }
                        elif action == "respond_undo":
                            accept = bool(payload.get("accept"))
                            next_state = draft_engine.respond_undo_request(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                accept=accept,
                            )
                            notice = {
                                "tone": "success" if accept else "info",
                                "key": "match.notice.undoAccepted" if accept else "match.notice.undoRejected",
                                "message": "Yêu cầu xin lùi đã được đồng ý."
                                if accept
                                else "Yêu cầu xin lùi đã bị từ chối.",
                            }
                        elif action == "cancel_undo_request":
                            next_state = draft_engine.cancel_undo_request(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                            )
                            notice = {
                                "tone": "info",
                                "key": "match.notice.undoCancelled",
                                "message": "Yêu cầu xin lùi đã được hủy.",
                            }
                        elif action == "set_weapon":
                            slot = int(payload.get("slot", -1))
                            raw_weapon_slug = payload.get("weaponSlug")
                            weapon_slug = (
                                raw_weapon_slug.strip()
                                if isinstance(raw_weapon_slug, str) and raw_weapon_slug.strip()
                                else None
                            )
                            refinement = int(payload.get("refinement", 1))
                            raw_side = payload.get("side")
                            target_side: SideName | None = raw_side if raw_side in ("blue", "red") else None
                            raw_wcc = payload.get("weaponCustomCostId")
                            weapon_custom_cost_id = (
                                raw_wcc if isinstance(raw_wcc, str) and raw_wcc.strip() else None
                            )
                            next_state = draft_engine.set_pick_weapon(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                target_side=target_side,
                                slot=slot,
                                weapon_slug=weapon_slug,
                                refinement=refinement,
                                weapon_custom_cost_id=weapon_custom_cost_id,
                            )
                        elif action == "set_character_custom_cost":
                            slot = int(payload.get("slot", -1))
                            raw_side = payload.get("side")
                            target_side: SideName | None = raw_side if raw_side in ("blue", "red") else None
                            raw_cid = payload.get("customCostId")
                            custom_cost_id = (
                                raw_cid if isinstance(raw_cid, str) and raw_cid.strip() else None
                            )
                            next_state = draft_engine.set_pick_character_custom_cost(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                target_side=target_side,
                                slot=slot,
                                custom_cost_id=custom_cost_id,
                            )
                        elif action == "reorder_lineup":
                            raw_side = payload.get("side")
                            if raw_side not in ("blue", "red"):
                                raise AppError(
                                    400,
                                    "INVALID_SIDE",
                                    "Bên chọn phải là Xanh (blue) hoặc Đỏ (red).",
                                    error_key="error.match.invalidSide",
                                )
                            raw_order = payload.get("order")
                            if not isinstance(raw_order, list) or any(
                                not isinstance(x, int) or isinstance(x, bool) for x in raw_order
                            ):
                                raise AppError(
                                    400,
                                    "INVALID_LINEUP",
                                    "Thứ tự vị trí đội hình không hợp lệ.",
                                    error_key="error.match.invalidLineup",
                                )
                            next_state = draft_engine.reorder_lineup(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                side=raw_side,
                                order=raw_order,
                            )
                        elif action == "swap_3v3_rooms":
                            raw_side = payload.get("side")
                            if raw_side not in ("blue", "red"):
                                raise AppError(
                                    400,
                                    "INVALID_SIDE",
                                    "Bên chọn phải là Xanh (blue) hoặc Đỏ (red).",
                                    error_key="error.match.invalidSide",
                                )
                            from_room = payload.get("fromRoom")
                            to_room = payload.get("toRoom")
                            if (
                                not isinstance(from_room, int)
                                or isinstance(from_room, bool)
                                or not isinstance(to_room, int)
                                or isinstance(to_room, bool)
                            ):
                                raise AppError(
                                    400,
                                    "INVALID_LINEUP",
                                    "Thứ tự vị trí đội hình không hợp lệ.",
                                    error_key="error.match.invalidLineup",
                                )
                            next_state = draft_engine.swap_3v3_rooms(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                side=raw_side,
                                from_room=from_room,
                                to_room=to_room,
                            )
                        elif action == "lock_weapons":
                            next_state = draft_engine.lock_weapons(state, user_id=user.id)
                        elif action == "use_signora":
                            next_state = draft_engine.use_signora(state, user_id=user.id)
                            actor_side = draft_engine._find_user_side(state, user.id)
                            notice = {
                                "tone": "info",
                                "key": "match.notice.signoraUsed",
                                "params": self._side_params(next_state, actor_side),
                                "message": f"{self._side_label(next_state, actor_side)} đã kích hoạt Signora (-3 Cost).",
                            }
                        elif action == "request_weapon_unlock":
                            next_state = draft_engine.request_weapon_unlock(state, user_id=user.id)
                            req_side = (
                                next_state.weapon_unlock_request.requester_side
                                if next_state.weapon_unlock_request
                                else None
                            )
                            notice = {
                                "tone": "info",
                                "key": "match.notice.weaponUnlockRequested",
                                "params": self._side_params(next_state, req_side),
                                "message": f"{self._side_label(next_state, req_side)} xin mở khóa để đổi lại vũ khí.",
                            }
                        elif action == "respond_weapon_unlock":
                            accept = bool(payload.get("accept"))
                            next_state = draft_engine.respond_weapon_unlock(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                accept=accept,
                            )
                            notice = {
                                "tone": "success" if accept else "info",
                                "key": (
                                    "match.notice.weaponUnlockAccepted"
                                    if accept
                                    else "match.notice.weaponUnlockRejected"
                                ),
                                "message": (
                                    "Yêu cầu đổi lại vũ khí đã được chấp nhận."
                                    if accept
                                    else "Yêu cầu đổi lại vũ khí đã bị từ chối."
                                ),
                            }
                        elif action == "cancel_weapon_unlock_request":
                            next_state = draft_engine.cancel_weapon_unlock_request(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                            )
                            notice = {
                                "tone": "info",
                                "key": "match.notice.weaponUnlockCancelled",
                                "message": "Yêu cầu đổi lại vũ khí đã được hủy.",
                            }
                        elif action == "update_chamber_draft":
                            chambers = payload.get("chambers")
                            if not isinstance(chambers, list):
                                raise AppError(
                                    400,
                                    "INVALID_CHAMBER_TIMES",
                                    "Dữ liệu thời gian 3 ải không hợp lệ.",
                                    error_key="error.match.invalidChamberTimes",
                                )
                            raw_side = payload.get("side")
                            target_side: SideName | None = (
                                raw_side if raw_side in ("blue", "red") else None
                            )
                            next_state = draft_engine.update_chamber_draft(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                target_side=target_side,
                                chambers=chambers,
                            )
                        elif action == "submit_scores":
                            chambers = payload.get("chambers")
                            if not isinstance(chambers, list):
                                raise AppError(
                                    400,
                                    "INVALID_CHAMBER_TIMES",
                                    "Dữ liệu thời gian 3 ải không hợp lệ.",
                                    error_key="error.match.invalidChamberTimes",
                                )
                            raw_side = payload.get("side")
                            if raw_side is not None and raw_side not in ("blue", "red"):
                                raise AppError(
                                    400,
                                    "INVALID_SIDE",
                                    "Bên chọn phải là Xanh (blue) hoặc Đỏ (red).",
                                    error_key="error.match.invalidSide",
                                )
                            target_side: SideName | None = raw_side
                            actor_side = draft_engine._find_user_side(state, user.id)
                            next_state = draft_engine.submit_chamber_times(
                                state,
                                user_id=user.id,
                                user_role=user.role,
                                target_side=target_side,
                                chambers=chambers,
                            )
                            submitted_side: SideName | None = target_side or actor_side
                            if (
                                state.status == "scoring"
                                and next_state.status == "scoring"
                                and submitted_side is not None
                                and (user.role == "admin" or actor_side != submitted_side)
                            ):
                                notice = {
                                    "tone": "info",
                                    "key": "match.notice.scoresSubmittedForSide",
                                    "params": {
                                        "actorName": user.display_name,
                                        **self._side_params(next_state, submitted_side),
                                    },
                                    "message": f"{user.display_name} đã nhập thời gian 3 phòng cho {self._side_label(next_state, submitted_side)}.",
                                }
                            if (
                                state.status == "scoring"
                                and next_state.status == "between_games"
                                and next_state.next_game_setup
                            ):
                                if next_state.next_game_setup.auto_swapped:
                                    notice = {
                                        "tone": "info",
                                        "key": "match.notice.gameDrawAutoSwap",
                                        "params": {
                                            "gameNumber": state.current_game,
                                            "nextGame": state.current_game + 1,
                                        },
                                        "message": f"Ván {state.current_game} hòa! Hệ thống tự động đảo bên Xanh ↔ Đỏ cho Ván {state.current_game + 1}.",
                                    }
                                else:
                                    notice = {
                                        "tone": "info",
                                        "key": "match.notice.gameFinishedLoserPicks",
                                        "params": {
                                            "gameNumber": state.current_game,
                                            "nextGame": state.current_game + 1,
                                        },
                                        "message": f"Kết thúc Ván {state.current_game}. Người thua được chọn bên cho Ván {state.current_game + 1}.",
                                    }
                        else:
                            raise AppError(
                                400,
                                "UNKNOWN_ACTION",
                                f"Hành động không hợp lệ: {action}",
                                error_key="error.match.unknownAction",
                                params={"action": str(action)},
                            )

                        broadcast_version = await self._save_match_state(db, match, next_state)
                        self._sync_phase_timer(code, next_state)
        except AppError:
            if expired_state is not None:
                await self.broadcast_state(
                    code,
                    expired_state,
                    notice=expired_notice,
                    state_version=expired_version,
                )
            raise

        await self.broadcast_state(
            code,
            next_state,
            notice=notice,
            state_version=broadcast_version,
        )
        if action in ("select_side", "leave_side") and next_state.format == "3v3":
            user_sockets = [
                ws
                for ws in self._connections.get(code, set())
                if self._ws_users.get(ws) == user.id
            ]
            if user_sockets:
                hist = self.get_team_chat_history_payload(code, next_state, user.id)
                await self._send_to_sockets(
                    code,
                    user_sockets,
                    hist if hist is not None else {"type": "team_chat:cleared"},
                )
        return next_state


room_manager = RoomManager()
