from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings


def test_register_login_uid_and_admin_rbac(test_client: TestClient) -> None:
    settings = get_settings()

    # 1. Đăng ký tài khoản Player bằng UID 9-10 chữ số
    reg_res = test_client.post(
        "/api/auth/register",
        json={
            "uid": "801234567",
            "displayName": "Nhà Lữ Hành A",
            "email": "",
            "password": "Password123",
        },
    )
    assert reg_res.status_code == 200
    player_data = reg_res.json()
    assert player_data["user"]["uid"] == "801234567"
    assert player_data["user"]["role"] == "player"
    player_token = player_data["token"]

    # 2. Player không được phép tạo hoặc chỉnh sửa Bộ luật (403)
    rules_res = test_client.get("/api/rulesets")
    assert rules_res.status_code == 200
    rulesets = rules_res.json()
    assert len(rulesets) == 1
    default_rs = rulesets[0]

    forbidden_res = test_client.post(
        "/api/rulesets",
        headers={"Authorization": f"Bearer {player_token}"},
        json={
            "name": "Luật Hack",
            "description": "",
            "isActive": True,
            "isDefault": False,
            "config": default_rs["config"],
        },
    )
    assert forbidden_res.status_code == 403
    assert forbidden_res.json()["code"] == "FORBIDDEN"

    # 3. Đăng nhập tài khoản Admin mặc định
    admin_res = test_client.post(
        "/api/auth/login",
        json={
            "uid": settings.SEED_ADMIN_UID,
            "password": settings.SEED_ADMIN_PASSWORD,
            "remember": True,
        },
    )
    assert admin_res.status_code == 200
    admin_data = admin_res.json()
    assert admin_data["user"]["role"] == "admin"
    admin_token = admin_data["token"]

    # 4. Admin tạo bộ luật mới thành công
    create_rs_res = test_client.post(
        "/api/rulesets",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "name": "Luật Giải Mùa 2",
            "description": "4★ Bennett C6 tính 0.5 cost",
            "isActive": True,
            "isDefault": False,
            "config": {
                **default_rs["config"],
                "costRules": {
                    **default_rs["config"]["costRules"],
                    "characterOverrides": {
                        "bennett": [0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.5],
                    },
                },
            },
        },
    )
    assert create_rs_res.status_code == 200
    created_rs = create_rs_res.json()
    assert created_rs["config"]["costRules"]["characterOverrides"]["bennett"][6] == 0.5


def test_super_admin_role_management_and_secret_key(
    test_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = get_settings()

    # Đăng ký 2 tài khoản Player
    p1_res = test_client.post(
        "/api/auth/register",
        json={"uid": "805555501", "displayName": "Player One", "password": "Password123"},
    )
    assert p1_res.status_code == 200
    p1_id = p1_res.json()["user"]["id"]
    p1_token = p1_res.json()["token"]

    p2_res = test_client.post(
        "/api/auth/register",
        json={"uid": "805555502", "displayName": "Player Two", "password": "Password123"},
    )
    assert p2_res.status_code == 200
    p2_id = p2_res.json()["user"]["id"]
    p2_token = p2_res.json()["token"]

    # Đăng nhập Chủ hệ thống (SEED_ADMIN_UID)
    super_res = test_client.post(
        "/api/auth/login",
        json={
            "uid": settings.SEED_ADMIN_UID,
            "password": settings.SEED_ADMIN_PASSWORD,
            "remember": True,
        },
    )
    assert super_res.status_code == 200
    super_data = super_res.json()
    assert super_data["user"]["isSuperAdmin"] is True
    super_id = super_data["user"]["id"]
    super_token = super_data["token"]

    # Player thường bị chặn khỏi /api/admin/users
    assert (
        test_client.get(
            "/api/admin/users",
            headers={"Authorization": f"Bearer {p1_token}"},
        ).status_code
        == 403
    )

    # Chủ hệ thống liệt kê & tìm kiếm tài khoản
    list_res = test_client.get(
        "/api/admin/users?q=805555501",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert list_res.status_code == 200
    assert [u["uid"] for u in list_res.json()] == ["805555501"]

    # Chủ hệ thống nâng Player One lên Admin thường
    promote_res = test_client.patch(
        f"/api/admin/users/{p1_id}/role",
        headers={"Authorization": f"Bearer {super_token}"},
        json={"role": "admin"},
    )
    assert promote_res.status_code == 200
    assert promote_res.json()["role"] == "admin"

    # Player One lúc này là Admin thường (isSuperAdmin=False): tạo được Bộ luật,
    # nhưng KHÔNG được phép vào /api/admin/users hay phong/hạ quyền Admin khác
    p1_me = test_client.get("/api/auth/me", headers={"Authorization": f"Bearer {p1_token}"}).json()
    assert p1_me["role"] == "admin"
    assert p1_me["isSuperAdmin"] is False

    default_rs = test_client.get("/api/rulesets").json()[0]
    assert (
        test_client.post(
            "/api/rulesets",
            headers={"Authorization": f"Bearer {p1_token}"},
            json={
                "name": "Luật Admin Thường",
                "description": "",
                "isActive": True,
                "isDefault": False,
                "config": default_rs["config"],
            },
        ).status_code
        == 200
    )
    assert (
        test_client.get(
            "/api/admin/users",
            headers={"Authorization": f"Bearer {p1_token}"},
        ).status_code
        == 403
    )
    assert (
        test_client.patch(
            f"/api/admin/users/{super_id}/role",
            headers={"Authorization": f"Bearer {p1_token}"},
            json={"role": "player"},
        ).status_code
        == 403
    )
    assert (
        test_client.patch(
            f"/api/admin/users/{p2_id}/role",
            headers={"Authorization": f"Bearer {p1_token}"},
            json={"role": "admin"},
        ).status_code
        == 403
    )

    # Chủ hệ thống không thể tự hạ quyền chính mình
    self_demote = test_client.patch(
        f"/api/admin/users/{super_id}/role",
        headers={"Authorization": f"Bearer {super_token}"},
        json={"role": "player"},
    )
    assert self_demote.status_code == 400
    assert self_demote.json()["code"] == "CANNOT_DEMOTE_SELF"

    # Kiểm tra ADMIN_SECRET_KEY từ xa (không cần JWT)
    assert (
        test_client.get(
            "/api/admin/users",
            headers={"X-Admin-Secret": "wrong-key"},
        ).status_code
        == 403
    )

    monkeypatch.setenv("ADMIN_SECRET_KEY", "my-super-secret-2026")
    get_settings.cache_clear()
    try:
        assert (
            test_client.get(
                "/api/admin/users",
                headers={"X-Admin-Secret": "wrong-key"},
            ).status_code
            == 403
        )

        # Thăng Player Two lên Admin bằng X-Admin-Secret theo UID
        secret_promote = test_client.post(
            "/api/admin/users/by-uid",
            headers={"X-Admin-Secret": "my-super-secret-2026"},
            json={"uid": "805555502", "role": "admin"},
        )
        assert secret_promote.status_code == 200
        assert secret_promote.json()["role"] == "admin"

        p2_me = test_client.get("/api/auth/me", headers={"Authorization": f"Bearer {p2_token}"}).json()
        assert p2_me["role"] == "admin"
        assert p2_me["isSuperAdmin"] is False

        # Không được hạ quyền Seed Admin kể cả khi dùng Secret Key
        demote_seed = test_client.post(
            "/api/admin/users/by-uid",
            headers={"X-Admin-Secret": "my-super-secret-2026"},
            json={"uid": settings.SEED_ADMIN_UID, "role": "player"},
        )
        assert demote_seed.status_code == 400
        assert demote_seed.json()["code"] == "CANNOT_DEMOTE_SEED_ADMIN"

        # Hạ Player One xuống lại player
        demote_p1 = test_client.patch(
            f"/api/admin/users/{p1_id}/role",
            headers={"X-Admin-Secret": "my-super-secret-2026"},
            json={"role": "player"},
        )
        assert demote_p1.status_code == 200
        assert demote_p1.json()["role"] == "player"
    finally:
        monkeypatch.delenv("ADMIN_SECRET_KEY", raising=False)
        get_settings.cache_clear()


def test_update_profile_display_name_email_and_change_password(test_client: TestClient) -> None:
    # Đăng ký 2 tài khoản
    u1_res = test_client.post(
        "/api/auth/register",
        json={"uid": "807777001", "displayName": "Original Name", "email": "", "password": "OldPassword1"},
    )
    assert u1_res.status_code == 200
    u1_token = u1_res.json()["token"]
    u1_headers = {"Authorization": f"Bearer {u1_token}"}

    u2_res = test_client.post(
        "/api/auth/register",
        json={"uid": "807777002", "displayName": "Other Player", "email": "taken@example.com", "password": "Password123"},
    )
    assert u2_res.status_code == 200

    # Đổi tên hiển thị & thêm email hợp lệ
    upd_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"displayName": "  Updated Traveler  ", "email": "NewMail@Example.com"},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["displayName"] == "Updated Traveler"
    assert upd_res.json()["email"] == "newmail@example.com"

    # Kiểm tra lưu bền vững qua GET /api/auth/me
    me_res = test_client.get("/api/auth/me", headers=u1_headers)
    assert me_res.status_code == 200
    assert me_res.json()["displayName"] == "Updated Traveler"
    assert me_res.json()["email"] == "newmail@example.com"

    # Từ chối email trùng với tài khoản khác
    dup_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"email": "taken@example.com"},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["code"] == "EMAIL_TAKEN"
    assert dup_res.json()["errorKey"] == "error.auth.emailTaken"

    # Giữ nguyên email của chính mình -> 200
    same_email_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"email": "newmail@example.com"},
    )
    assert same_email_res.status_code == 200
    assert same_email_res.json()["email"] == "newmail@example.com"

    # Xóa email về None
    clear_email_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"email": ""},
    )
    assert clear_email_res.status_code == 200
    assert clear_email_res.json()["email"] is None

    # Tên hiển thị None -> 400 DISPLAY_NAME_REQUIRED
    null_name_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"displayName": None},
    )
    assert null_name_res.status_code == 400
    assert null_name_res.json()["code"] == "DISPLAY_NAME_REQUIRED"
    assert null_name_res.json()["errorKey"] == "error.auth.displayNameRequired"

    # Tên hiển thị quá ngắn -> 422
    short_name_res = test_client.patch(
        "/api/auth/me",
        headers=u1_headers,
        json={"displayName": "A"},
    )
    assert short_name_res.status_code == 422

    # Đổi mật khẩu: sai mật khẩu hiện tại -> 400
    bad_pw_res = test_client.post(
        "/api/auth/change-password",
        headers=u1_headers,
        json={"currentPassword": "WrongPassword1", "newPassword": "NewPassword2"},
    )
    assert bad_pw_res.status_code == 400
    assert bad_pw_res.json()["code"] == "INVALID_CURRENT_PASSWORD"
    assert bad_pw_res.json()["errorKey"] == "error.auth.invalidCurrentPassword"

    # Đổi mật khẩu: trùng mật khẩu hiện tại -> 400
    same_pw_res = test_client.post(
        "/api/auth/change-password",
        headers=u1_headers,
        json={"currentPassword": "OldPassword1", "newPassword": "OldPassword1"},
    )
    assert same_pw_res.status_code == 400
    assert same_pw_res.json()["code"] == "PASSWORD_UNCHANGED"
    assert same_pw_res.json()["errorKey"] == "error.auth.passwordUnchanged"

    # Đổi mật khẩu thành công
    ok_pw_res = test_client.post(
        "/api/auth/change-password",
        headers=u1_headers,
        json={"currentPassword": "OldPassword1", "newPassword": "NewPassword2"},
    )
    assert ok_pw_res.status_code == 200
    assert ok_pw_res.json() == {"ok": True}

    # Đăng nhập bằng mật khẩu cũ thất bại, mật khẩu mới thành công
    old_login = test_client.post(
        "/api/auth/login",
        json={"uid": "807777001", "password": "OldPassword1", "remember": False},
    )
    assert old_login.status_code == 401

    new_login = test_client.post(
        "/api/auth/login",
        json={"uid": "807777001", "password": "NewPassword2", "remember": False},
    )
    assert new_login.status_code == 200
    assert new_login.json()["user"]["displayName"] == "Updated Traveler"

