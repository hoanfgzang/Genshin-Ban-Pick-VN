from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.data_loader import get_characters, set_dynamic_characters
from app.services.character_sync import check_for_new_characters
from app.services.notification_manager import notification_manager


def _register_and_login(
    client: TestClient,
    uid: str,
    display_name: str,
    password: str = "password123",
) -> str:
    res = client.post(
        "/api/auth/register",
        json={"uid": uid, "displayName": display_name, "password": password},
    )
    assert res.status_code == 200, res.text
    return res.json()["token"]


def _login_admin(client: TestClient) -> str:
    settings = get_settings()
    res = client.post(
        "/api/auth/login",
        json={"uid": settings.SEED_ADMIN_UID, "password": settings.SEED_ADMIN_PASSWORD},
    )
    assert res.status_code == 200, res.text
    return res.json()["token"]


def _fake_remote_chars() -> list[dict]:
    return [
        {
            "id": "10009991",
            "slug": "test-hero-one",
            "name": "Test Hero One",
            "names": {
                "vi": "Anh Hùng Thử Nghiệm 1",
                "en": "Test Hero One",
                "ko": "테스트 영웅 1",
            },
            "rarity": 5,
            "element": "pyro",
            "weapon": "sword",
            "region": "nodkrai",
            "release": "2026-12-20",
            "icon": "https://gi.yatta.moe/assets/UI/UI_AvatarIcon_TestHeroOne.png",
            "card": None,
        },
        {
            "id": "10009992",
            "slug": "test-hero-two",
            "name": "Test Hero Two",
            "names": {
                "vi": "Anh Hùng Thử Nghiệm 2",
                "en": "Test Hero Two",
                "ko": "테스트 영웅 2",
            },
            "rarity": 4,
            "element": "hydro",
            "weapon": "catalyst",
            "region": "nodkrai",
            "release": "2026-12-20",
            "icon": "https://gi.yatta.moe/assets/UI/UI_AvatarIcon_TestHeroTwo.png",
            "card": None,
        },
    ]


def test_character_sync_detects_merges_notifies_and_respects_interval(test_client: TestClient):
    set_dynamic_characters([])
    try:
        user_token = _register_and_login(test_client, "800001234", "PlayerOne")
        admin_token = _login_admin(test_client)
        session_factory = notification_manager._session_factory
        assert session_factory is not None
        assert test_client.portal is not None

        t0 = datetime(2026, 12, 21, 10, 0, 0, tzinfo=timezone.utc)
        with patch(
            "app.services.character_sync.fetch_remote_characters",
            new=AsyncMock(return_value=_fake_remote_chars()),
        ) as mock_fetch:
            result = test_client.portal.call(
                lambda: check_for_new_characters(session_factory, force=False, now_override=t0)
            )

        assert mock_fetch.await_count == 1
        assert result.checked is True
        assert result.status == "ok"
        assert len(result.new_characters) == 2
        assert result.notified_users == 2  # admin + PlayerOne
        assert result.next_check_at == t0 + timedelta(
            days=get_settings().AUTO_SYNC_CHARACTERS_INTERVAL_DAYS
        )

        # GET /api/characters bao gồm cả nhân vật mới
        cat_res = test_client.get("/api/characters")
        assert cat_res.status_code == 200
        slugs = {c["slug"] for c in cat_res.json()}
        assert "test-hero-one" in slugs
        assert "test-hero-two" in slugs
        assert "test-hero-one" in {c["slug"] for c in get_characters()}

        # Lần kiểm tra thứ 2 trước hạn 1 ngày không gọi API lại
        with patch(
            "app.services.character_sync.fetch_remote_characters",
            new=AsyncMock(return_value=_fake_remote_chars()),
        ) as mock_fetch_skip:
            res_skip = test_client.portal.call(
                lambda: check_for_new_characters(
                    session_factory,
                    force=False,
                    now_override=t0 + timedelta(hours=12),
                )
            )
        assert mock_fetch_skip.await_count == 0
        assert res_skip.checked is False

        # Player nhận được thông báo new_characters
        notif_res = test_client.get(
            "/api/me/notifications",
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert notif_res.status_code == 200
        items = notif_res.json()["items"]
        assert len(items) == 1
        notif = items[0]
        assert notif["kind"] == "new_characters"
        assert notif["status"] == "pending"
        assert len(notif["characters"]) == 2

        # Player có thể thêm nhân vật mới vào Kho nhân vật
        inv_res = test_client.put(
            "/api/me/inventory",
            headers={"Authorization": f"Bearer {user_token}"},
            json={
                "version": 1,
                "characters": {
                    "test-hero-one": {"slug": "test-hero-one", "constellation": 2, "level": 90}
                },
                "updatedAt": t0.isoformat(),
            },
        )
        assert inv_res.status_code == 200
        assert "test-hero-one" in inv_res.json()["characters"]

        # Đánh dấu "add" cho thông báo
        resp_add = test_client.post(
            f"/api/me/notifications/{notif['id']}/respond",
            headers={"Authorization": f"Bearer {user_token}"},
            json={"action": "add"},
        )
        assert resp_add.status_code == 200
        assert resp_add.json()["status"] == "added"
        assert resp_add.json()["isRead"] is True

        # Admin có thể đánh dấu "dismiss"
        admin_notif_res = test_client.get(
            "/api/me/notifications",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        admin_notif_id = admin_notif_res.json()["items"][0]["id"]
        resp_dismiss = test_client.post(
            f"/api/me/notifications/{admin_notif_id}/respond",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"action": "dismiss"},
        )
        assert resp_dismiss.status_code == 200
        assert resp_dismiss.json()["status"] == "dismissed"

        # Player thường bị chặn ở endpoint admin catalog-sync
        forbidden_res = test_client.get(
            "/api/admin/catalog-sync/status",
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert forbidden_res.status_code == 403

        # Super Admin xem được status
        status_res = test_client.get(
            "/api/admin/catalog-sync/status",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert status_res.status_code == 200
        assert status_res.json()["intervalDays"] == 1
        assert status_res.json()["dynamicCharacterCount"] == 2
    finally:
        set_dynamic_characters([])
