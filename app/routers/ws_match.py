from __future__ import annotations

import logging

import anyio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

logger = logging.getLogger(__name__)

from ..core.config import get_settings
from ..core.database import async_session_maker
from ..core.errors import AppError
from ..core.security import decode_access_token
from ..models.user import User
from ..services import draft_engine
from ..services.room_manager import room_manager

router = APIRouter(tags=["ws-match"])


async def _resolve_ws_user(websocket: WebSocket) -> User | None:
    settings = get_settings()
    token = websocket.query_params.get("token") or websocket.cookies.get(settings.COOKIE_NAME)
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    user_id = payload.get("sub")
    if not user_id:
        return None
    factory = room_manager._session_factory or async_session_maker
    async with factory() as db:
        res = await db.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()


@router.websocket("/ws/matches/{code}")
async def match_websocket(websocket: WebSocket, code: str) -> None:
    code = code.upper()
    factory = room_manager._session_factory or async_session_maker
    async with factory() as db:
        exists = await room_manager.match_exists(db, code)

    if not exists:
        await websocket.close(code=4404, reason="Match not found")
        return

    user = await _resolve_ws_user(websocket)
    await websocket.accept()

    snapshot = await room_manager.connect_and_get_state(
        code, websocket, user_id=user.id if user else None
    )
    if snapshot is None:
        await websocket.close(code=4404, reason="Match not found")
        return

    initial_state, initial_version, catchup_notice, should_broadcast = snapshot

    try:
        await websocket.send_json(
            room_manager.build_state_envelope(
                code,
                initial_state,
                catchup_notice,
                state_version=initial_version,
            )
        )
        history_payload = room_manager.get_team_chat_history_payload(
            code, initial_state, user.id if user else None
        )
        if history_payload is not None:
            await websocket.send_json(history_payload)
        if should_broadcast:
            await room_manager.broadcast_state(
                code,
                initial_state,
                notice=catchup_notice,
                state_version=initial_version,
                exclude=websocket,
            )

        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue

            if data.get("action") == "ping":
                epoch, version = room_manager.get_room_meta(code)
                raw_client_time = data.get("clientTime")
                client_time = (
                    raw_client_time
                    if isinstance(raw_client_time, (int, float))
                    and not isinstance(raw_client_time, bool)
                    else None
                )
                await websocket.send_json(
                    {
                        "type": "pong",
                        "serverNow": draft_engine.utc_now().isoformat(),
                        "clientTime": client_time,
                        "serverEpoch": epoch,
                        "stateVersion": version,
                    }
                )
                continue

            if not user:
                await websocket.send_json(
                    {
                        "type": "match:error",
                        "code": "UNAUTHORIZED",
                        "errorKey": "error.ws.guestReadOnly",
                        "message": "Bạn đang xem với tư cách Khách. Hãy đăng nhập tài khoản Player để thao tác.",
                    }
                )
                continue

            try:
                async with factory() as db:
                    res = await db.execute(select(User).where(User.id == user.id))
                    live_user = res.scalar_one_or_none()
                if not live_user:
                    await websocket.send_json(
                        {
                            "type": "match:error",
                            "code": "UNAUTHORIZED",
                            "errorKey": "error.ws.userNotFound",
                            "message": "Tài khoản không còn tồn tại.",
                        }
                    )
                    continue
                if data.get("action") == "send_team_chat":
                    await room_manager.handle_team_chat(code, live_user, data.get("content"))
                else:
                    await room_manager.handle_action(code, live_user, data)
            except AppError as err:
                err_payload: dict[str, object] = {
                    "type": "match:error",
                    "code": err.code,
                    "message": err.message,
                }
                if err.error_key:
                    err_payload["errorKey"] = err.error_key
                if err.params:
                    err_payload["params"] = err.params
                await websocket.send_json(err_payload)
            except Exception:
                logger.exception("Unhandled WS match error in room %s", code)
                await websocket.send_json(
                    {
                        "type": "match:error",
                        "code": "WS_SERVER_ERROR",
                        "errorKey": "error.ws.serverError",
                        "message": "Đã xảy ra lỗi xử lý từ máy chủ.",
                    }
                )
    except WebSocketDisconnect:
        with anyio.CancelScope(shield=True):
            await room_manager.disconnect_and_notify(code, websocket)
    except Exception:
        with anyio.CancelScope(shield=True):
            await room_manager.disconnect_and_notify(code, websocket)
