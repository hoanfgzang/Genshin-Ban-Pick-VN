# Genshin Ban/Pick VN

Ứng dụng web thi đấu **Ban/Pick nhân vật Genshin Impact 1v1 thời gian thực**, quản lý kho nhân vật cá nhân (C0–C6 và Lv 90/95/100), hệ thống **Cost cân bằng** theo từng bộ luật, chọn vũ khí khi thi đấu và tính điểm 3 ải theo mốc `10:00`.

## Tính năng chính

- **Tài khoản & Phân quyền**:
  - Đăng ký & đăng nhập bằng **UID Genshin (9–10 chữ số) + mật khẩu** (email tùy chọn hoặc cấu hình bắt buộc qua `REQUIRE_EMAIL`).
  - **Chế độ Khách**: lưu kho nhân vật cục bộ trên trình duyệt, xem Bộ luật/bảng Cost và theo dõi trực tiếp trận đấu.
  - **Admin**: đầy đủ quyền của Player + tạo/chỉnh sửa/xóa Bộ luật, thứ tự từng lượt Ban/Pick, bảng Cost nhân vật (`4★/5★`, `C0–C6`), Cost vũ khí & thời gian cộng thêm khi tinh luyện (`4★–5★`, `R1–R5`) và các mốc cộng giây.
- **Kho nhân vật & Hồ sơ cá nhân (`/profile`)**:
  - Lưu nhân vật sở hữu kèm cung mệnh (`C0–C6`) và level (`90/95/100`). Vũ khí **không** cần lưu vào kho tài khoản.
  - Đổi **Ảnh đại diện (Avatar)** từ bộ 126 icon nhân vật Genshin có sẵn hoặc tải ảnh riêng từ máy (hỗ trợ kéo/thu phóng cắt vuông trực tiếp trên trình duyệt), bật/tắt **Công khai kho nhân vật**, và đăng xuất nhanh từ menu Avatar trên Header hoặc trang Hồ sơ.
- **Cài đặt tài khoản & Cá nhân hóa (`/settings`)**:
  - Truy cập nhanh từ menu biểu tượng người dùng góc phải trên thanh Header.
  - **Hồ sơ cá nhân**: chỉnh sửa tên hiển thị, email, ảnh đại diện, quyền riêng tư kho nhân vật và đổi mật khẩu (bắt buộc xác nhận mật khẩu hiện tại).
  - **Cài đặt cá nhân**: chuyển ngôn ngữ (`VI`/`EN`/`KO`), chọn kiểu thanh Header Desktop (thu gọn biểu tượng có hoạt ảnh sổ xuống khi di chuột / luôn hiển thị tên), giảm hiệu ứng chuyển động, bật/tắt âm thanh cảnh báo lượt & lời mời, bật/tắt popup nổi lời mời và chế độ mở Kho nhân vật mặc định.
- **Cộng đồng Người chơi & Mời thi đấu Realtime (`/players`, `/players/:uid`)**:
  - Tìm kiếm người chơi theo UID Genshin hoặc tên hiển thị, xem trạng thái trực tuyến, kho nhân vật công khai (chế độ chỉ đọc) và lịch sử trận đấu gần đây.
  - Gửi lời mời thi đấu trực tiếp từ phòng chờ hoặc từ trang hồ sơ người chơi khác; người được mời nhận **popup lời mời realtime** (qua WebSocket `/ws/notifications`) kèm **Chuông thông báo** trên Header để tham gia hoặc từ chối ngay lập tức.
- **Hệ thống Bộ luật & Cost (`/rules`)**:
  - Mặc định 1 bộ luật chuẩn (**mỗi bên 3 Ban + 8 Pick**, đội Xanh Dương bên trái Ban trước & Pick trước).
  - Cost mặc định: nhân vật 5★ `C0 = 1 cost` (`+1` mỗi cung mệnh), vũ khí 5★ `1 cost` (tinh luyện `R2–R5` cộng thẳng `+5s/bậc` vào điểm tổng), nhân vật 4★ có thể gán Cost riêng (hỗ trợ số lẻ như `0.5`).
  - Cost sử dụng quy đổi thành **giây cộng thêm (điểm)** theo mốc do Admin cài đặt.
- **Phòng đấu Realtime (`/lobby`, `/match/:code`)**:
  - Hỗ trợ 3 thể thức: **1v1 BO1**, **1v1 BO3**, và **3v3 · BETA** (2 đội × 3 thành viên, Snake Draft 1 Ban + 24 Pick/đội từ toàn bộ game với luật Nhà Lữ Hành khác hệ, **hệ thống thời gian riêng cho 3v3**: mặc định Ban `120s`, Pick `150s`, Thời gian gốc đội `400s`, Chia phòng & Vũ khí `900s`, quá giờ xử thua `900s`, kéo thả chia 3 phòng × 8 NV tự động đồng bộ C0–C6 từ kho & báo đỏ `"Không có"` khi thiếu, tính phẳng `1 cost = 5s` không giới hạn mốc).
  - **Tạm dừng an toàn & Tự đẩy về trận (3v3 & 1v1):** khi bất kỳ người chơi ngồi ghế nào mất kết nối ở pha Ban/Pick hoặc Chia phòng/Vũ khí, trận đấu không bị huỷ mà tạm dừng đóng băng đồng hồ (hiển thị rõ tên/phòng người mất kết nối); khi kết nối lại/mở lại web sẽ lập tức đẩy người chơi về đúng phòng trận và tiếp tục.
  - **Check Cost người chơi:** tra cứu kho & Cost thật theo từng người chơi, giả lập đội hình (gắn vũ khí + tinh luyện + tự khóa vũ khí trấn theo C0–C6), bảng Cost bộ luật ngay trong phòng trận (cùng Cost khi hover Draft 3v3) và ngoài trận tại `/rules`, `/profile`, `/players/:uid`.
  - Tạo phòng theo bộ luật, mời đối thủ qua link/mã 6 ký tự, chọn bên **Xanh Dương (Trái)** hoặc **Đỏ (Phải)**.
  - Tự động gắn cung mệnh & level từ kho khi Pick nhân vật; cho phép điền **Vũ khí (`R1–R5`)** ngay cạnh nhân vật lúc đang Pick hoặc trong khoảng thời gian trống sau khi Ban/Pick xong.
  - Nhập thời gian hoàn thành 3 ải (`Phút : Giây`), hệ thống lấy `10:00 − thời gian nhập` ở mỗi ải cộng vào điểm Cost — **bên có tổng điểm thấp nhất thắng**.
- **Đa ngôn ngữ (`VI` / `EN` / `KO`)**:
  - Hỗ trợ đầy đủ **Tiếng Việt**, **English**, và **한국어** cho toàn bộ giao diện, tên nhân vật/vũ khí (kèm tìm kiếm đa ngôn ngữ), thông báo lỗi API và thông báo realtime trong phòng đấu.
  - Tự động nhận diện ngôn ngữ trình duyệt lần đầu truy cập và lưu lựa chọn người dùng qua nút chuyển ngôn ngữ trên thanh tiêu đề hoặc trang đăng nhập.
- **Đóng góp & Góp ý (`/feedback`)**:
  - Người dùng đã đăng ký tài khoản UID Genshin (`Player` / `Admin`) gửi đề xuất cải tiến hoặc báo lỗi về máy chủ (có giới hạn chờ 60 giây chống spam).
  - Toàn bộ feedback được bảo mật trên server và **chỉ Chủ hệ thống (Admin gốc)** mới có quyền xem, tìm kiếm, đánh dấu trạng thái (`Mới` / `Đã xem` / `Đã ghi nhận`) hoặc xóa.

## Cài đặt & chạy local

### 1. Backend Python (`app/`)

Yêu cầu: Python 3.11+ (khuyến nghị tạo virtualenv trong `app/.venv`).

```powershell
py -m venv app/.venv
.\app\.venv\Scripts\python.exe -m pip install -r app/requirements.txt
.\app\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Tài khoản **Admin gốc (Chủ hệ thống)** được tự động khởi tạo khi chạy lần đầu (cấu hình qua biến môi trường trong `app/.env`, tham khảo `app/.env.example`):
- **UID**: `100000000` (hoặc đặt `SEED_ADMIN_UID` theo UID của bạn khi deploy lên server)
- **Mật khẩu**: `admin12345` (hãy đổi `SEED_ADMIN_PASSWORD` khi chạy thật)
- **Phân quyền tài khoản khác**:
  - Trên web: đăng nhập Chủ hệ thống và vào mục **Quản lý tài khoản** (`/admin/users`), hoặc mở khóa từ xa bằng `ADMIN_SECRET_KEY`.
  - Qua CLI từ máy cá nhân lên server:
    ```powershell
    .\app\.venv\Scripts\python.exe -m app.scripts.set_role <UID> --api-url https://your-server.com --secret <ADMIN_SECRET_KEY>
    ```

Chạy kiểm thử Backend:
```powershell
.\app\.venv\Scripts\python.exe -m pytest app/tests -v
```

### 2. Frontend React (`web/`)

Yêu cầu: Node.js + `pnpm`.

```powershell
cd web
pnpm install
pnpm dev
```

Frontend chạy mặc định ở `http://localhost:5173` và tự động proxy `/api` + `/ws` sang Backend Python (`127.0.0.1:8000`).

Các lệnh kiểm tra trong `web/`:
```powershell
pnpm lint          # Kiểm tra ESLint + React Compiler
pnpm build         # Kiểm tra TypeScript (tsc -b) và build production
pnpm test -- --run # Chạy unit tests (Vitest)
```

## Cập nhật dữ liệu Nhân vật & Vũ khí

Khi Genshin Impact ra nhân vật hoặc vũ khí mới:

```powershell
py assets/dataminer2.py                   # Cập nhật nhân vật (kèm tên vi/en/ko) -> web/src/data/characters.json
py assets/dataminer_weapons.py            # Cập nhật vũ khí (kèm tên vi/en/ko)  -> web/src/data/weapons.json
py assets/dataminer2.py --localize-only   # Chỉ làm giàu/cập nhật bản dịch tên 3 ngôn ngữ cho dữ liệu hiện có
py assets/dataminer_weapons.py --localize-only
```
