from __future__ import annotations

from fastapi.testclient import TestClient


def test_http_errors_include_error_key_and_params(test_client: TestClient) -> None:
    # 1. Login sai mật khẩu -> UNAUTHORIZED + errorKey
    bad_login = test_client.post(
        "/api/auth/login",
        json={"uid": "809999999", "password": "WrongPassword123", "remember": False},
    )
    assert bad_login.status_code == 401
    body = bad_login.json()
    assert body["code"] == "UNAUTHORIZED"
    assert body["errorKey"] == "error.auth.invalidCredentials"
    assert body["message"]

    # 2. Đăng ký thành công rồi đăng ký trùng UID -> UID_TAKEN + errorKey
    reg = test_client.post(
        "/api/auth/register",
        json={"uid": "809999901", "displayName": "Player I18N", "password": "Password123"},
    )
    assert reg.status_code == 200
    token = reg.json()["token"]

    dup = test_client.post(
        "/api/auth/register",
        json={"uid": "809999901", "displayName": "Player Dup", "password": "Password123"},
    )
    assert dup.status_code == 409
    dup_body = dup.json()
    assert dup_body["code"] == "UID_TAKEN"
    assert dup_body["errorKey"] == "error.auth.uidTaken"

    # 3. Player tạo bộ luật -> FORBIDDEN + errorKey
    rulesets = test_client.get("/api/rulesets").json()
    forbidden = test_client.post(
        "/api/rulesets",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Blocked",
            "description": "",
            "isActive": True,
            "isDefault": False,
            "config": rulesets[0]["config"],
        },
    )
    assert forbidden.status_code == 403
    f_body = forbidden.json()
    assert f_body["code"] == "FORBIDDEN"
    assert f_body["errorKey"] == "error.forbiddenAdmin"

    # 4. Tìm trận không tồn tại -> NOT_FOUND + errorKey
    missing = test_client.get("/api/matches/ZZZZZZ")
    assert missing.status_code == 404
    m_body = missing.json()
    assert m_body["code"] == "MATCH_NOT_FOUND"
    assert m_body["errorKey"] == "error.match.notFound"


def test_ws_error_and_notice_include_i18n_keys(test_client: TestClient) -> None:
    reg = test_client.post(
        "/api/auth/register",
        json={"uid": "809999902", "displayName": "WS Player", "password": "Password123"},
    )
    assert reg.status_code == 200
    token = reg.json()["token"]

    rs_id = test_client.get("/api/rulesets").json()[0]["id"]
    match_res = test_client.post(
        "/api/matches",
        headers={"Authorization": f"Bearer {token}"},
        json={"rulesetId": rs_id},
    )
    assert match_res.status_code == 200
    code = match_res.json()["code"]

    with test_client.websocket_connect(f"/ws/matches/{code}?token={token}") as ws:
        initial = ws.receive_json()
        assert initial["type"] == "match:state"

        # Chọn bên thành công
        ws.send_json({"action": "select_side", "side": "blue"})
        joined = ws.receive_json()
        assert joined["type"] == "match:state"
        assert joined["state"]["sides"]["blue"]["player"]["displayName"] == "WS Player"

        # Sẵn sàng khi kho 0 nhân vật -> match:error có errorKey + params
        ws.send_json({"action": "set_ready", "ready": True})
        err_msg = ws.receive_json()
        assert err_msg["type"] == "match:error"
        assert err_msg["errorKey"] == "error.match.notEnoughCharacters"
        assert err_msg["params"]["owned"] == 0
        assert err_msg["params"]["required"] >= 1

        # Action không hợp lệ -> match:error có errorKey + params
        ws.send_json({"action": "totally_fake_action"})
        unknown_err = ws.receive_json()
        assert unknown_err["type"] == "match:error"
        assert unknown_err["errorKey"] == "error.match.unknownAction"
        assert unknown_err["params"]["action"] == "totally_fake_action"


def test_http_validation_unknown_route_and_500_return_error_codes(
    test_client: TestClient,
) -> None:
    # 1. Validation error (422) -> VALIDATION_ERROR + errorKey
    bad_reg = test_client.post(
        "/api/auth/register",
        json={"uid": "abc", "displayName": "X", "password": "123"},
    )
    assert bad_reg.status_code == 422
    v_body = bad_reg.json()
    assert v_body["code"] == "VALIDATION_ERROR"
    assert v_body["errorKey"] == "error.validation"

    # 2. Unknown route (404) -> HTTP_404 + errorKey + params
    unknown = test_client.get("/api/nonexistent-endpoint")
    assert unknown.status_code == 404
    u_body = unknown.json()
    assert u_body["code"] == "HTTP_404"
    assert u_body["errorKey"] == "error.httpStatus"
    assert u_body["params"] == {"status": 404}

    # 3. Unhandled 500 -> INTERNAL_SERVER_ERROR without leaking exception detail
    app = test_client.app

    @app.get("/api/_test-boom")
    async def _test_boom() -> None:
        raise RuntimeError("secret db detail")

    no_raise_client = TestClient(app, raise_server_exceptions=False)
    boom_res = no_raise_client.get("/api/_test-boom")
    assert boom_res.status_code == 500
    assert "secret db detail" not in boom_res.text
    b_body = boom_res.json()
    assert b_body["code"] == "INTERNAL_SERVER_ERROR"
    assert b_body["errorKey"] == "error.internalServer"
