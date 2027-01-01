# PROJECT_CONTEXT

## 1. Dự án là gì

**Genshin Ban/Pick VN** — ứng dụng web cho cộng đồng người chơi Genshin Impact Việt Nam, tổ chức các trận thi đấu **La Hoàn (Spiral Abyss) 1v1** theo thể thức Ban/Pick nhân vật có **Cost cân bằng**.

Tầm nhìn dài hạn (từ chủ dự án): giao lưu & kết nối người chơi, tổ chức/theo dõi trận, hồ sơ người dùng, thống kê thắng/thua & thành tích, các tính năng cộng đồng về sau.

> [!WARNING]
> **Tầm nhìn ≠ hiện trạng.** Hiện tại sản phẩm mới là *công cụ thi đấu Ban/Pick realtime + kho nhân vật + bộ luật*. Các mục cộng đồng (kết nối, hồ sơ công khai, thống kê, giải đấu) **chưa có code**. Đừng viết như thể đã có; khi được yêu cầu thêm, coi đó là tính năng mới (Tier 2 nếu cần schema/API mới).

Ngôn ngữ giao diện, tên nhân vật/vũ khí & thông báo lỗi: **đa ngôn ngữ — Tiếng Việt (`vi`), English (`en`), 한국어 (`ko`)** (tự nhận diện theo trình duyệt, lưu `localStorage`, xem ADR-019). Mã nguồn, tên biến, commit: tiếng Anh.

## 2. Trạng thái tính năng

| Tính năng | Trạng thái | Nơi hiện thực chính |
|---|---|---|
| Đăng ký/đăng nhập UID + mật khẩu | ✅ Xong | `app/routers/auth.py`, `web/src/features/auth/` |
| Chế độ Khách (kho cục bộ, xem trận) | ✅ Xong | `web/src/services/mock/`, `authStore` |
| Phân quyền Player / Admin / Super admin | ✅ Xong | `app/core/deps.py`, `routers/admin_users.py`, `pages/AdminUsersPage.tsx` |
| Kho nhân vật cá nhân (C0–C6, Lv 90/95/100), chỉnh Avatar & ẩn/hiện kho | ✅ Xong | `routers/inventory.py`, `routers/auth.py`, `services/avatar.py`, `features/inventory/`, `features/profile/` |
| Trang Cài đặt (`/settings`): Hồ sơ cá nhân (tên, email, mật khẩu, avatar) & Cài đặt cá nhân (ngôn ngữ, Header, âm thanh, popup, giảm chuyển động, chế độ kho) | ✅ Xong | `routers/auth.py`, `features/settings/`, `pages/SettingsPage.tsx`, `lib/sound.ts` |
| Header Desktop thu gọn biểu tượng + hoạt ảnh sổ xuống logo & tên đầy đủ | ✅ Xong | `components/layout/AppShell.tsx`, `NavIcons.tsx`, `UserMenu.tsx` |
| Bộ luật & Cost (CRUD, CSV, custom cost & vũ khí trấn C0–C6, mốc giây) | ✅ Xong | `routers/rulesets.py`, `schemas/ruleset.py`, `features/rules/` |
| Phòng đấu 1v1 realtime, BO1/BO3 | ✅ Xong | `services/draft_engine.py`, `room_manager.py`, `features/match/` |
| Thể thức Giải Đấu 3v3 (BETA — 6 người, Snake Draft 50 bước, thời gian riêng, chia 3 phòng × 8 NV) | 🧪 BETA | `services/draft_engine.py`, `schemas/ruleset.py`, `Team3v3RosterGrid.tsx`, `PostDraftTeamsStage.tsx` |
| Tạm dừng khi ngắt kết nối (3v3 & 1v1, Ban/Pick & Chia phòng/VK) + tự đẩy về trận | ✅ Xong | `room_manager.py`, `routers/matches.py`, `ws_notifications.py`, `useActiveMatchRedirect.ts` |
| Check Cost người chơi (trong trận, giả lập đội hình, `/rules`, `/profile`, hover 3v3) | ✅ Xong | `web/src/features/cost/`, `MatchPage.tsx`, `RuleSetViewer.tsx`, `Team3v3RosterGrid.tsx` |
| Timer lượt, reserve time, overtime/forfeit, undo | ✅ Xong | `draft_engine.py`, `room_manager.py` |
| Chọn vũ khí + tinh luyện, xin mở khóa vũ khí, nhập 3 ải realtime, tie-break | ✅ Xong | `draft_engine.py`, `cost_engine.py`, `PostDraftTeamsStage.tsx`, `MatchScoringPhase.tsx` |
| Luật đặc biệt Signora (-3 Cost) & Supachai (BO3 chọn lại 1 NV) | ✅ Xong | `schemas/ruleset.py`, `draft_engine.py`, `RuleSetEditor.tsx`, `DraftStage.tsx` |
| Nhà Lữ Hành chọn nguyên tố | ✅ Xong | `services/traveler.py`, `TravelerElementDialog.tsx` |
| Danh sách trận gần đây (20) | ✅ Xong (trong Lobby) | `GET /api/me/matches`, `LobbyPage.tsx` |
| Góp ý & Cải tiến hệ thống (`/feedback`) | ✅ Xong | `routers/feedbacks.py`, `features/feedback/`, `pages/FeedbackPage.tsx` |
| Đa ngôn ngữ (`vi` / `en` / `ko`) + dữ liệu tên 3 thứ tiếng + dịch lỗi/notice realtime | ✅ Xong | `web/src/i18n/`, `LanguageSwitcher.tsx`, `app/core/errors.py`, `room_manager.py` |
| Hồ sơ công khai / tìm kiếm người chơi (`/players`, `/players/:uid`) | ✅ Xong | `routers/users.py`, `pages/PlayersPage.tsx`, `pages/PublicProfilePage.tsx` |
| Mời người chơi vào trận & thông báo realtime (`/ws/notifications` + Chuông) | ✅ Xong | `routers/notifications.py`, `ws_notifications.py`, `services/notification_manager.py`, `features/notifications/` |
| Tự động kiểm tra nhân vật mới (mỗi 1 ngày) & nhắc thêm vào Kho | ✅ Xong | `services/character_sync.py`, `routers/admin_catalog_sync.py`, `models/catalog_sync.py`, `NewCharactersPromptDialog.tsx` |
| Tinh chỉnh UI bảng draft | 🔧 Đang làm (theo git log) | `features/match/DraftSlotsBoard.tsx`, `DualRosterGrid.tsx` |
| Thống kê tỷ lệ thắng, thành tích tổng hợp | ❌ Chưa có (mới có dữ liệu thô trong `matches.state_json`) | — |
| Trang lịch sử/replay trận | ❌ Chưa có | — |
| Giải đấu/bracket, overlay stream | ❌ Chưa có | — |
| OAuth, quên mật khẩu, xác thực email | ❌ Chưa có | — |
| CI/CD, deploy production | ❌ Chưa có | — |

## 3. Thuật ngữ

| Thuật ngữ | Nghĩa trong code |
|---|---|
| **UID** | UID Genshin 9–10 chữ số, dùng làm tên đăng nhập (`User.uid`) |
| **Cung mệnh C0–C6** | `constellation` 0..6 của nhân vật |
| **Level** | chỉ nhận `90 | 95 | 100` |
| **Bộ luật (RuleSet)** | cấu hình trận: thứ tự ban/pick, timer, cost, tie-break. Lưu `rulesets.config_json` (`RuleSetConfig`) |
| **Draft step** | một lượt `{step, side, action: ban|pick, seconds?}` |
| **Phase (draft)** | nhóm bước từ các Ban liên tiếp tới hết các Pick kế tiếp (`split_draft_into_phases`) |
| **Side** | `blue` (Xanh Dương, bên trái) / `red` (Đỏ, bên phải). Mặc định Blue ban & pick trước |
| **Cost** | điểm "giá" của nhân vật (theo C) + vũ khí; tổng Cost → **giây phạt** qua `milestones` |
| **Refinement R1–R5** | tinh luyện vũ khí; cộng thêm giây (mặc định 5★: 0/5/10/15/20s) |
| **Ải (chamber)** | 3 ải; mỗi ải nhập thời gian `mm:ss`, điểm = `10:00 − thời gian` |
| **Điểm cuối (finalScore)** | phạt từ Cost + giây tinh luyện + giây overtime + tổng điểm 3 ải (xem `_compute_final_score`); **thấp hơn thắng** |
| **Tie-break** | `none | lower_cost | fewer_4star | lower_cost_then_fewer_4star` |
| **Weapon phase** | giai đoạn điền vũ khí sau khi ban/pick xong, có timeout |
| **Lineup** | thứ tự sắp xếp các nhân vật đã pick (`reorder_lineup`) |
| **Traveler** | Nhà Lữ Hành: kho lưu `traveler-boy/girl`; khi pick dùng slug theo nguyên tố |
| **Super admin** | admin có `uid == SEED_ADMIN_UID`; quyền phân role |
| **Guest** | người dùng không đăng nhập; chỉ phía frontend; xem được, không thao tác trận |
| **Match code** | mã phòng 6 ký tự (bảng chữ không có `I O 0 1`) |
| **Ruleset snapshot** | bản sao luật đóng băng vào trận lúc tạo (`matches.ruleset_snapshot`, `MatchState.ruleset`) |

## 4. Luật chơi cốt lõi (rút từ code & README)

1. Host tạo phòng từ một bộ luật đang active; chọn BO1/BO3. Đối thủ vào bằng mã/link; mỗi bên chọn Blue/Red; cả hai bấm sẵn sàng.
2. **Draft** theo `draft_steps`. Mặc định: mỗi bên 3 Ban + 8 Pick (22 bước). Nhân vật chỉ được pick từ **kho của chính người chơi** (cung mệnh/level lấy từ kho). Không pick trùng (trừ khi `allow_duplicate_pick`); BO3: không được pick lại nhân vật đã pick ở ván trước (`_previously_picked_slugs_for_user`).
3. Hết giờ lượt → server tự xử lý (Ban: bỏ lượt; Pick: chọn ngẫu nhiên). Quá `max_overtime_seconds` → xử thua (`forfeit_timeout`). Có thể bật reserve time.
4. **Weapon phase**: điền vũ khí R1–R5 (không lưu trong kho tài khoản); khóa hoặc hết giờ → chuyển sang chấm điểm.
5. **Scoring**: mỗi bên nhập thời gian 3 ải; khi cả hai đã nộp, server tính điểm & xác định thắng (thấp hơn thắng; hòa → theo tie-break).
6. BO3: thắng 2 ván; giữa các ván có `between_games` (chọn bên ván sau, tự đổi bên).

Chi tiết số liệu (milestone, cost mặc định) nằm trong `app/schemas/ruleset.py::default_ruleset_config` và seed ở `app/main.py`. **Không hard-code lại** các con số này trong tài liệu hoặc code mới.

## 5. Người dùng & vai trò

| Role | Làm được |
|---|---|
| Guest | xem Bộ luật, xem trận (khán giả), lưu kho trên trình duyệt |
| Player | + kho nhân vật trên server, tạo/tham gia trận, gửi góp ý (`/feedback`) |
| Admin | + CRUD bộ luật |
| Super admin | + đổi role người dùng (`/admin/users`, hoặc CLI `set_role` + `ADMIN_SECRET_KEY`), xem & quản lý toàn bộ góp ý người dùng (`/feedback`) |

## 6. Dữ liệu game

- `web/src/data/characters.json` (128 mục) và `weapons.json` (222 mục) do `assets/dataminer2.py`, `assets/dataminer_weapons.py` sinh ra khi game có bản cập nhật (kèm trường `names: { vi, en, ko }` lấy từ `gi.yatta.moe/api/v2/{en,vi,kr}`). **Backend cũng đọc các file này** (xem ARCHITECTURE §6).
- Ảnh: `web/public/character_cards/*.webp`, `web/public/weapons/*.png` theo `slug`.

## 7. Ràng buộc quan trọng

- Giữ nguyên codebase, kiến trúc, tính năng hiện có (yêu cầu của chủ dự án).
- Backend (Python) là **nguồn quyết định** kết quả trận; frontend không được là nơi tin cậy duy nhất.
- Mọi chuỗi hiển thị cho người dùng đi qua `web/src/i18n/` với đủ 3 ngôn ngữ (`vi`, `en`, `ko`); thông báo lỗi backend trả `message` tiếng Việt fallback kèm `errorKey`/`params` (ADR-019).

_Cập nhật lần cuối: 2027-01-01 (thêm trang Cài đặt /settings, API đổi thông tin/mật khẩu & Header icon sổ xuống — ADR-025)._
