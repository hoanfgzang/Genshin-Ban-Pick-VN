from __future__ import annotations

import asyncio
from typing import Any

from fastapi import WebSocket
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


class NotificationManager:
    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = {}
        self._session_factory: async_sessionmaker[AsyncSession] | None = None

    def bind_session_factory(self, factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = factory
        self._connections.clear()

    def clear_all(self) -> None:
        self._connections.clear()

    def is_online(self, user_id: str) -> bool:
        sockets = self._connections.get(user_id)
        return bool(sockets)

    async def connect(self, user_id: str, ws: WebSocket) -> None:
        await ws.accept()
        self._connections.setdefault(user_id, set()).add(ws)

    def disconnect(self, user_id: str, ws: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if not sockets:
            return
        sockets.discard(ws)
        if not sockets:
            self._connections.pop(user_id, None)

    async def send_to_user(self, user_id: str, payload: dict[str, Any]) -> None:
        sockets = list(self._connections.get(user_id, set()))
        if not sockets:
            return

        async def _send_one(ws: WebSocket) -> WebSocket | None:
            try:
                await asyncio.wait_for(ws.send_json(payload), timeout=5.0)
                return None
            except Exception:
                return ws

        results = await asyncio.gather(*(_send_one(ws) for ws in sockets))
        for dead in results:
            if dead is not None:
                self.disconnect(user_id, dead)


notification_manager = NotificationManager()
