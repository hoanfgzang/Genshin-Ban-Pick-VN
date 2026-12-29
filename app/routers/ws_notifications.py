from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from ..core.config import get_settings
from ..core.database import async_session_maker
from ..core.security import decode_access_token
from ..models.user import User
from ..services import draft_engine
from ..services.notification_manager import notification_manager
from ..services.room_manager import room_manager

router = APIRouter(tags=["ws-notifications"])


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
    factory = notification_manager._session_factory or async_session_maker
    async with factory() as db:
        res = await db.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()


@router.websocket("/ws/notifications")
async def notifications_websocket(websocket: WebSocket) -> None:
    user = await _resolve_ws_user(websocket)
    if not user:
        await websocket.accept()
        await websocket.close(code=4401, reason="Unauthorized")
        return

    await notification_manager.connect(user.id, websocket)
    try:
        factory = notification_manager._session_factory or async_session_maker
        active_match = None
        async with factory() as db:
            active_match = await room_manager.find_active_match_for_user(db, user.id)
        await websocket.send_json(
            {
                "type": "notification:hello",
                "serverNow": draft_engine.utc_now().isoformat(),
                "activeMatch": active_match.model_dump(by_alias=True) if active_match else None,
            }
        )
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue
            if data.get("action") == "ping":
                await websocket.send_json(
                    {
                        "type": "pong",
                        "serverNow": draft_engine.utc_now().isoformat(),
                    }
                )
    except WebSocketDisconnect:
        notification_manager.disconnect(user.id, websocket)
    except Exception:
        notification_manager.disconnect(user.id, websocket)
