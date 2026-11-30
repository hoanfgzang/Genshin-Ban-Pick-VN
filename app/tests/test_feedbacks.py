from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.routers import feedbacks as feedbacks_router


def test_feedback_submission_rbac_and_cooldown(test_client: TestClient) -> None:
    # 1. Chưa đăng nhập không thể gửi hoặc xem feedback (401)
    assert (
        test_client.post(
            "/api/feedbacks",
            json={"title": "Góp ý ẩn danh", "content": "Nội dung góp ý đủ dài hơn 10 ký tự."},
        ).status_code
        == 401
    )
    assert test_client.get("/api/feedbacks").status_code == 401

    # 2. Đăng ký 2 tài khoản Player
    p1_res = test_client.post(
        "/api/auth/register",
        json={"uid": "801111111", "displayName": "Nhà Lữ Hành Một", "password": "Password123"},
    )
    assert p1_res.status_code == 200
    p1_token = p1_res.json()["token"]

    p2_res = test_client.post(
        "/api/auth/register",
        json={"uid": "802222222", "displayName": "Nhà Lữ Hành Hai", "password": "Password123"},
    )
    assert p2_res.status_code == 200
    p2_token = p2_res.json()["token"]

    # 3. Validate độ dài tiêu đề / nội dung (422)
    short_title = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {p1_token}"},
        json={"title": "ab", "content": "Nội dung hợp lệ trên mười ký tự."},
    )
    assert short_title.status_code == 422
    assert short_title.json()["code"] == "VALIDATION_ERROR"

    short_content = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {p1_token}"},
        json={"title": "Tiêu đề hợp lệ", "content": "Ngắn"},
    )
    assert short_content.status_code == 422
    assert short_content.json()["code"] == "VALIDATION_ERROR"

    # 4. Player 1 gửi góp ý hợp lệ -> 200 (chỉ trả id & createdAt)
    ok_res = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {p1_token}"},
        json={
            "title": "  Đề xuất thêm bộ lọc trận đấu  ",
            "content": "  Mong hệ thống bổ sung bộ lọc xem lại các trận BO3 gần đây.  ",
        },
    )
    assert ok_res.status_code == 200
    submitted = ok_res.json()
    assert "id" in submitted
    assert "createdAt" in submitted
    fb_id = submitted["id"]

    # 5. Player 1 gửi liên tiếp trong vòng 60s -> bị chặn 429 FEEDBACK_COOLDOWN
    cooldown_res = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {p1_token}"},
        json={
            "title": "Gửi liên tục lần hai",
            "content": "Nội dung thử gửi liên tiếp ngay sau lần đầu tiên.",
        },
    )
    assert cooldown_res.status_code == 429
    assert cooldown_res.json()["code"] == "FEEDBACK_COOLDOWN"

    # 6. Player 2 (tài khoản khác) vẫn gửi bình thường, không bị ảnh hưởng cooldown của Player 1
    p2_submit = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {p2_token}"},
        json={
            "title": "Góp ý về bảng Cost vũ khí",
            "content": "Đề xuất hiển thị rõ hơn chú thích tinh luyện vũ khí 5 sao.",
        },
    )
    assert p2_submit.status_code == 200

    # 7. Player bị chặn 403 khi cố xem/sửa/xóa feedback
    assert (
        test_client.get(
            "/api/feedbacks",
            headers={"Authorization": f"Bearer {p1_token}"},
        ).status_code
        == 403
    )
    assert (
        test_client.patch(
            f"/api/feedbacks/{fb_id}/status",
            headers={"Authorization": f"Bearer {p1_token}"},
            json={"status": "read"},
        ).status_code
        == 403
    )
    assert (
        test_client.delete(
            f"/api/feedbacks/{fb_id}",
            headers={"Authorization": f"Bearer {p1_token}"},
        ).status_code
        == 403
    )


def test_only_root_admin_can_manage_feedbacks(
    test_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = get_settings()
    monkeypatch.setattr(feedbacks_router, "FEEDBACK_COOLDOWN_SECONDS", 0)

    # Tạo 1 Player gửi góp ý và 1 tài khoản sẽ được nâng lên Admin thường (không phải Root Admin)
    sender_res = test_client.post(
        "/api/auth/register",
        json={"uid": "803333301", "displayName": "Người Góp Ý", "password": "Password123"},
    )
    assert sender_res.status_code == 200
    sender_token = sender_res.json()["token"]

    mod_res = test_client.post(
        "/api/auth/register",
        json={"uid": "803333302", "displayName": "Admin Giải Đấu", "password": "Password123"},
    )
    assert mod_res.status_code == 200
    mod_id = mod_res.json()["user"]["id"]
    mod_token = mod_res.json()["token"]

    # Đăng nhập Chủ hệ thống (Root Admin) để cấp quyền Admin thường cho mod
    super_login = test_client.post(
        "/api/auth/login",
        json={
            "uid": settings.SEED_ADMIN_UID,
            "password": settings.SEED_ADMIN_PASSWORD,
            "remember": True,
        },
    )
    assert super_login.status_code == 200
    super_token = super_login.json()["token"]

    promote = test_client.patch(
        f"/api/admin/users/{mod_id}/role",
        headers={"Authorization": f"Bearer {super_token}"},
        json={"role": "admin"},
    )
    assert promote.status_code == 200

    # Player và Admin thường gửi góp ý thành công
    f1 = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {sender_token}"},
        json={
            "title": "Cải tiến đồng hồ đếm ngược",
            "content": "Âm báo khi còn 5 giây cuối ở lượt Pick sẽ rất hữu ích.",
        },
    ).json()
    f2_res = test_client.post(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {mod_token}"},
        json={
            "title": "Bổ sung xuất ảnh kết quả trận",
            "content": "Cho phép tải ảnh tổng kết đội hình và điểm số sau trận đấu.",
        },
    )
    assert f2_res.status_code == 200
    f2 = f2_res.json()

    # Admin thường (isSuperAdmin=False) KHÔNG có quyền xem, đổi trạng thái hay xóa feedback (403)
    assert (
        test_client.get(
            "/api/feedbacks",
            headers={"Authorization": f"Bearer {mod_token}"},
        ).status_code
        == 403
    )
    assert (
        test_client.patch(
            f"/api/feedbacks/{f1['id']}/status",
            headers={"Authorization": f"Bearer {mod_token}"},
            json={"status": "acknowledged"},
        ).status_code
        == 403
    )
    assert (
        test_client.delete(
            f"/api/feedbacks/{f1['id']}",
            headers={"Authorization": f"Bearer {mod_token}"},
        ).status_code
        == 403
    )

    # Chỉ Chủ hệ thống (Root Admin) xem được toàn bộ danh sách
    list_res = test_client.get(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert list_res.status_code == 200
    all_items = list_res.json()
    assert len(all_items) == 2
    assert all(item["status"] == "new" for item in all_items)

    # Tìm kiếm theo từ khóa q
    search_res = test_client.get(
        "/api/feedbacks?q=đồng hồ",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert search_res.status_code == 200
    assert [i["id"] for i in search_res.json()] == [f1["id"]]

    # Chủ hệ thống cập nhật trạng thái new -> acknowledged và lọc theo status
    patch_res = test_client.patch(
        f"/api/feedbacks/{f1['id']}/status",
        headers={"Authorization": f"Bearer {super_token}"},
        json={"status": "acknowledged"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "acknowledged"

    filtered = test_client.get(
        "/api/feedbacks?status=acknowledged",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert filtered.status_code == 200
    assert [i["id"] for i in filtered.json()] == [f1["id"]]

    # Chủ hệ thống xóa f2 thành công; xóa lại lần nữa báo 404
    del_res = test_client.delete(
        f"/api/feedbacks/{f2['id']}",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert del_res.status_code == 200
    assert del_res.json() == {"ok": True}

    del_again = test_client.delete(
        f"/api/feedbacks/{f2['id']}",
        headers={"Authorization": f"Bearer {super_token}"},
    )
    assert del_again.status_code == 404
    assert del_again.json()["code"] == "FEEDBACK_NOT_FOUND"

    remaining = test_client.get(
        "/api/feedbacks",
        headers={"Authorization": f"Bearer {super_token}"},
    ).json()
    assert [i["id"] for i in remaining] == [f1["id"]]
