from __future__ import annotations

import base64
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.database import create_engine_and_session, get_db
from app.core.security import hash_password
from app.main import create_app

# 1x1 transparent PNG (67 bytes, valid PNG magic bytes)
VALID_1X1_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
VALID_PNG_DATA_URL = "data:image/png;base64," + base64.b64encode(VALID_1X1_PNG_BYTES).decode("ascii")


def _register(client: TestClient, uid: str, name: str, email: str | None = None) -> tuple[dict, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "uid": uid,
            "displayName": name,
            "email": email,
            "password": "Password123",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    return data["user"], data["token"]


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_avatar_update_validation_and_binary_endpoint(test_client: TestClient) -> None:
    user, token = _register(test_client, "801111111", "FurinaMain", "secret@example.com")
    assert user["avatarUrl"] is None
    assert user["isInventoryPublic"] is True

    # 1. Chọn icon nhân vật Genshin hợp lệ
    r1 = test_client.patch(
        "/api/auth/me",
        json={"avatar": "char:jean"},
        headers=_auth_headers(token),
    )
    assert r1.status_code == 200
    assert r1.json()["avatarUrl"] == "/characters/jean.png"

    # 2. Từ chối slug nhân vật không tồn tại
    r_bad_char = test_client.patch(
        "/api/auth/me",
        json={"avatar": "char:unknown-hero-xyz"},
        headers=_auth_headers(token),
    )
    assert r_bad_char.status_code == 400
    assert r_bad_char.json()["code"] == "INVALID_AVATAR_CHARACTER"

    # 3. Tải ảnh custom base64 hợp lệ & tải binary qua GET /api/users/{uid}/avatar
    r2 = test_client.patch(
        "/api/auth/me",
        json={"avatar": VALID_PNG_DATA_URL},
        headers=_auth_headers(token),
    )
    assert r2.status_code == 200
    avatar_url = r2.json()["avatarUrl"]
    assert avatar_url is not None
    assert avatar_url.startswith("/api/users/801111111/avatar?v=")

    bin_res = test_client.get(avatar_url)
    assert bin_res.status_code == 200
    assert bin_res.headers["content-type"] == "image/png"
    assert "immutable" in bin_res.headers["cache-control"]
    assert bin_res.content == VALID_1X1_PNG_BYTES

    # 4. Từ chối dữ liệu giả mạo không có magic bytes ảnh
    fake_data = "data:image/png;base64," + base64.b64encode(b"not-an-image-payload-123456").decode("ascii")
    r_fake = test_client.patch(
        "/api/auth/me",
        json={"avatar": fake_data},
        headers=_auth_headers(token),
    )
    assert r_fake.status_code == 400
    assert r_fake.json()["code"] == "INVALID_AVATAR_IMAGE"

    # 5. Xóa avatar về mặc định
    r_clear = test_client.patch(
        "/api/auth/me",
        json={"avatar": None},
        headers=_auth_headers(token),
    )
    assert r_clear.status_code == 200
    assert r_clear.json()["avatarUrl"] is None


def test_public_profile_search_and_inventory_privacy(test_client: TestClient) -> None:
    _, token_a = _register(test_client, "802222222", "AliceAbyss", "alice-private@example.com")
    _, token_b = _register(test_client, "803333333", "BobAbyss", "bob-private@example.com")

    # Alice lưu 1 nhân vật vào kho
    inv_res = test_client.put(
        "/api/me/inventory",
        headers=_auth_headers(token_a),
        json={
            "version": 1,
            "characters": {
                "jean": {"slug": "jean", "constellation": 2, "level": 90},
            },
            "updatedAt": "2026-12-12T00:00:00Z",
        },
    )
    assert inv_res.status_code == 200

    # Bob tìm kiếm Alice và xem hồ sơ khi kho đang công khai
    search_res = test_client.get("/api/users?q=Alice", headers=_auth_headers(token_b))
    assert search_res.status_code == 200
    cards = search_res.json()
    assert len(cards) == 1
    assert cards[0]["uid"] == "802222222"
    assert cards[0]["ownedCount"] == 1
    assert "email" not in cards[0]

    pub_res = test_client.get("/api/users/802222222", headers=_auth_headers(token_b))
    assert pub_res.status_code == 200
    pub_data = pub_res.json()
    assert "email" not in pub_data
    assert pub_data["isInventoryPublic"] is True
    assert pub_data["inventory"]["characters"]["jean"]["constellation"] == 2

    # Alice ẩn kho nhân vật
    hide_res = test_client.patch(
        "/api/auth/me",
        json={"isInventoryPublic": False},
        headers=_auth_headers(token_a),
    )
    assert hide_res.status_code == 200
    assert hide_res.json()["isInventoryPublic"] is False

    # Bob xem lại: kho và ownedCount đều bị ẩn
    pub_hidden = test_client.get("/api/users/802222222", headers=_auth_headers(token_b))
    assert pub_hidden.status_code == 200
    assert pub_hidden.json()["isInventoryPublic"] is False
    assert pub_hidden.json()["ownedCount"] is None
    assert pub_hidden.json()["inventory"] is None

    # Chính Alice tự xem vẫn thấy kho của mình
    self_view = test_client.get("/api/users/802222222", headers=_auth_headers(token_a))
    assert self_view.status_code == 200
    assert self_view.json()["ownedCount"] == 1
    assert self_view.json()["inventory"] is not None


def test_realtime_match_invite_and_notification_flow(test_client: TestClient) -> None:
    _, token_host = _register(test_client, "804444444", "HostPlayer")
    _, token_guest = _register(test_client, "805555555", "InvitedPlayer")

    rulesets = test_client.get("/api/rulesets?active_only=true").json()
    ruleset_id = rulesets[0]["id"]

    match_res = test_client.post(
        "/api/matches",
        headers=_auth_headers(token_host),
        json={"rulesetId": ruleset_id, "format": "bo3"},
    )
    assert match_res.status_code == 200
    match_code = match_res.json()["code"]

    # Không thể tự mời chính mình
    self_inv = test_client.post(
        f"/api/matches/{match_code}/invites",
        headers=_auth_headers(token_host),
        json={"targetUid": "804444444"},
    )
    assert self_inv.status_code == 400
    assert self_inv.json()["code"] == "CANNOT_INVITE_SELF"

    with (
        test_client.websocket_connect(f"/ws/notifications?token={token_host}") as ws_host,
        test_client.websocket_connect(f"/ws/notifications?token={token_guest}") as ws_guest,
    ):
        assert ws_host.receive_json()["type"] == "notification:hello"
        assert ws_guest.receive_json()["type"] == "notification:hello"

        # Kiểm tra trạng thái online trên danh sách người chơi
        online_cards = test_client.get("/api/users?q=805555555").json()
        assert online_cards[0]["isOnline"] is True

        # Host gửi lời mời
        inv_res = test_client.post(
            f"/api/matches/{match_code}/invites",
            headers=_auth_headers(token_host),
            json={"targetUid": "805555555"},
        )
        assert inv_res.status_code == 200
        notif_id = inv_res.json()["id"]

        # Guest nhận ngay thông báo realtime qua WS
        pushed = ws_guest.receive_json()
        assert pushed["type"] == "notification:new"
        assert pushed["notification"]["id"] == notif_id
        assert pushed["notification"]["matchCode"] == match_code
        assert pushed["notification"]["matchFormat"] == "bo3"
        assert pushed["notification"]["sender"]["uid"] == "804444444"

        # Gửi trùng liên tiếp bị chặn cooldown 60s
        dup_inv = test_client.post(
            f"/api/matches/{match_code}/invites",
            headers=_auth_headers(token_host),
            json={"targetUid": "805555555"},
        )
        assert dup_inv.status_code == 400
        assert dup_inv.json()["code"] == "INVITE_COOLDOWN"

        # Kiểm tra danh sách thông báo của Guest có unreadCount == 1
        list_res = test_client.get("/api/me/notifications", headers=_auth_headers(token_guest))
        assert list_res.status_code == 200
        assert list_res.json()["unreadCount"] == 1

        # Guest bấm chấp nhận lời mời
        resp_res = test_client.post(
            f"/api/me/notifications/{notif_id}/respond",
            headers=_auth_headers(token_guest),
            json={"action": "accept"},
        )
        assert resp_res.status_code == 200
        assert resp_res.json()["status"] == "accepted"

        updated_msg = ws_guest.receive_json()
        assert updated_msg["type"] == "notification:updated"
        assert updated_msg["notification"]["status"] == "accepted"

        host_feedback = ws_host.receive_json()
        assert host_feedback["type"] == "invite:responded"
        assert host_feedback["status"] == "accepted"
        assert host_feedback["responder"]["uid"] == "805555555"

        after_list = test_client.get("/api/me/notifications", headers=_auth_headers(token_guest))
        assert after_list.json()["unreadCount"] == 0


def test_legacy_sqlite_users_table_auto_migrates_columns(tmp_path: Path) -> None:
    db_file = tmp_path / "legacy_gbp.db"
    conn = sqlite3.connect(db_file)
    conn.execute(
        """
        CREATE TABLE users (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            uid VARCHAR(16) NOT NULL UNIQUE,
            display_name VARCHAR(40) NOT NULL,
            email VARCHAR(120) UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            role VARCHAR(16) NOT NULL,
            created_at DATETIME NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO users (id, uid, display_name, email, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "legacy-user-1",
            "809876543",
            "LegacyTraveler",
            None,
            hash_password("LegacyPass123"),
            "player",
            "2026-11-01T00:00:00+00:00",
        ),
    )
    conn.commit()
    conn.close()

    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    legacy_engine, legacy_session_factory = create_engine_and_session(db_url)
    legacy_app = create_app(db_engine=legacy_engine, session_factory=legacy_session_factory)

    async def override_get_db():
        async with legacy_session_factory() as session:
            yield session

    legacy_app.dependency_overrides[get_db] = override_get_db

    with TestClient(legacy_app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"uid": "809876543", "password": "LegacyPass123", "remember": True},
        )
        assert login_res.status_code == 200, login_res.text
        user_payload = login_res.json()["user"]
        assert user_payload["displayName"] == "LegacyTraveler"
        assert user_payload["avatarUrl"] is None
        assert user_payload["isInventoryPublic"] is True
