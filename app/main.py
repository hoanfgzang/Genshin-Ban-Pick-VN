from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, select, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

from .core.config import get_settings
from .core.database import Base, async_session_maker, engine
from .core.errors import AppError
from .core.security import hash_password
from .models import (  # noqa: F401
    Announcement,
    CatalogSyncState,
    DiscoveredCharacter,
    Feedback,
    Match,
    Notification,
    RuleSet,
    User,
    UserCharacter,
)
from .routers import (
    admin_catalog_sync,
    admin_users,
    announcements,
    auth,
    catalog,
    feedbacks,
    inventory,
    matches,
    notifications,
    rulesets,
    users,
    ws_match,
    ws_notifications,
)
from .schemas.ruleset import default_ruleset_config
from .services.character_sync import (
    load_dynamic_characters_into_cache,
    run_character_sync_scheduler,
)
from .services.notification_manager import notification_manager
from .services.room_manager import room_manager


def ensure_legacy_schema_columns(sync_conn: Connection) -> None:
    inspector = inspect(sync_conn)
    if inspector.has_table("users"):
        existing_cols = {col["name"] for col in inspector.get_columns("users")}
        if "avatar" not in existing_cols:
            sync_conn.execute(text("ALTER TABLE users ADD COLUMN avatar TEXT"))
        if "is_inventory_public" not in existing_cols:
            sync_conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN is_inventory_public BOOLEAN NOT NULL DEFAULT 1"
                )
            )
    if inspector.has_table("notifications"):
        notif_cols = {col["name"] for col in inspector.get_columns("notifications")}
        if "payload_json" not in notif_cols:
            sync_conn.execute(text("ALTER TABLE notifications ADD COLUMN payload_json JSON"))
    if inspector.has_table("matches"):
        match_cols = {col["name"] for col in inspector.get_columns("matches")}
        if "participant_user_ids" not in match_cols:
            sync_conn.execute(text("ALTER TABLE matches ADD COLUMN participant_user_ids TEXT"))


async def seed_initial_data(session_factory: async_sessionmaker[AsyncSession]) -> None:
    settings = get_settings()
    async with session_factory() as db:
        admin_res = await db.execute(select(User).where(User.uid == settings.SEED_ADMIN_UID))
        admin = admin_res.scalar_one_or_none()
        if not admin:
            admin = User(
                uid=settings.SEED_ADMIN_UID,
                display_name=settings.SEED_ADMIN_NAME,
                email=None,
                password_hash=hash_password(settings.SEED_ADMIN_PASSWORD),
                role="admin",
            )
            db.add(admin)
            await db.flush()
        elif admin.role != "admin":
            admin.role = "admin"
            await db.flush()

        rs_res = await db.execute(select(RuleSet).limit(1))
        if not rs_res.scalar_one_or_none():
            default_cfg = default_ruleset_config()
            db.add(
                RuleSet(
                    name="Luật Chuẩn Giải Đấu (3 Ban · 8 Pick)",
                    description=(
                        "Bộ luật mặc định: mỗi bên 3 lượt Ban và 8 lượt Pick (đội Xanh Dương bên trái Ban trước & Pick trước). "
                        "Nhân vật 5★ C0 = 1 cost (+1 mỗi cung mệnh), vũ khí 5★ = 1 cost (tinh luyện R2–R5 cộng thẳng +5s/bậc vào tổng điểm). "
                        "Điểm cuối trận = Điểm cộng từ Cost + thời gian tinh luyện vũ khí + tổng (09:00 - thời gian hoàn thành) của 3 ải; ít điểm hơn thắng."
                    ),
                    is_active=True,
                    is_default=True,
                    config_json=default_cfg.model_dump(by_alias=True),
                    updated_by=admin.id,
                )
            )
        await db.commit()


def create_app(
    *,
    db_engine=engine,
    session_factory: async_sessionmaker[AsyncSession] = async_session_maker,
) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        room_manager.bind_session_factory(session_factory)
        notification_manager.bind_session_factory(session_factory)
        async with db_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.run_sync(ensure_legacy_schema_columns)
        await seed_initial_data(session_factory)
        await load_dynamic_characters_into_cache(session_factory)
        sync_task: asyncio.Task[None] | None = None
        if settings.AUTO_SYNC_CHARACTERS_ENABLED:
            sync_task = asyncio.create_task(run_character_sync_scheduler(session_factory))
        try:
            yield
        finally:
            if sync_task is not None:
                sync_task.cancel()
                try:
                    await sync_task
                except asyncio.CancelledError:
                    pass
            await room_manager.shutdown()
            notification_manager.clear_all()
            await db_engine.dispose()

    application = FastAPI(
        title="Genshin Ban/Pick VN API",
        version="1.0.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Server-Time", "X-Server-Epoch", "X-State-Version"],
    )

    @application.exception_handler(AppError)
    async def app_error_handler(_req: Request, exc: AppError) -> JSONResponse:
        content: dict[str, object] = {"code": exc.code, "message": exc.message}
        if exc.error_key:
            content["errorKey"] = exc.error_key
        if exc.params:
            content["params"] = exc.params
        return JSONResponse(
            status_code=exc.status_code,
            content=content,
        )

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _req: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors = exc.errors()
        first_msg = "Dữ liệu không hợp lệ."
        if errors:
            raw_msg = str(errors[0].get("msg", first_msg))
            first_msg = raw_msg.removeprefix("Value error, ")
        return JSONResponse(
            status_code=422,
            content={
                "code": "VALIDATION_ERROR",
                "message": first_msg,
                "errorKey": "error.validation",
            },
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _req: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "code": f"HTTP_{exc.status_code}",
                "message": f"Lỗi máy chủ ({exc.status_code}).",
                "errorKey": "error.httpStatus",
                "params": {"status": exc.status_code},
            },
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(
        req: Request, _exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled server error on %s %s", req.method, req.url.path)
        return JSONResponse(
            status_code=500,
            content={
                "code": "INTERNAL_SERVER_ERROR",
                "message": "Đã xảy ra lỗi hệ thống.",
                "errorKey": "error.internalServer",
            },
        )

    @application.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    application.include_router(auth.router)
    application.include_router(users.router)
    application.include_router(catalog.router)
    application.include_router(inventory.router)
    application.include_router(rulesets.router)
    application.include_router(admin_users.router)
    application.include_router(admin_catalog_sync.router)
    application.include_router(announcements.router)
    application.include_router(feedbacks.router)
    application.include_router(matches.router)
    application.include_router(notifications.router)
    application.include_router(ws_match.router)
    application.include_router(ws_notifications.router)

    return application


app = create_app()
