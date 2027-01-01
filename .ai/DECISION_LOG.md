# DECISION_LOG

Nhật ký quyết định kiến trúc (ADR). Quy tắc:
- Thêm ADR mới ở **cuối** bảng; **không sửa nội dung** ADR cũ — chỉ đổi `Status` thành *Superseded by ADR-xxx*.
- Quyết định Tier 2 (xem `DEVELOPMENT_WORKFLOW.md` §3) phải có ADR **trước hoặc cùng** thay đổi code.
- **Nguồn gốc** ghi rõ: `Inferred` = suy ra từ code/git sẵn có (chưa được chủ dự án xác nhận bằng văn bản); `Decided` = chủ dự án/AI đã chốt có ghi nhận.

## Mẫu ADR

```markdown
### ADR-0xx: Tiêu đề
- Ngày · Status (Proposed | Accepted | Superseded by ADR-yyy | Rejected) · Nguồn gốc (Inferred | Decided)
- **Bối cảnh:** …
- **Quyết định:** …
- **Hệ quả / đánh đổi:** …
- **Bằng chứng / liên kết:** file, commit
```

## Các quyết định hiện có (phục dựng từ codebase)

> [!NOTE]
> Các ADR-001…013 **phục dựng** từ source tại commit `0b4e185` để agent không đảo ngược nhầm. Chủ dự án có thể sửa `Status`/hệ quả khi xác nhận.

### ADR-001: Hai ứng dụng trong một repo, không monorepo tool
- 2026-11-28 · Accepted · Inferred
- **Quyết định:** `app/` (Python) và `web/` (React) độc lập; không `pnpm-workspace`, không `packages/shared`.
- **Hệ quả:** logic dùng chung bị trùng lặp (ADR-011); backend đọc dữ liệu từ `web/src/data` (ADR-012). `docs/BACKEND_PLAN.md` §3 (monorepo) **không được áp dụng**.
- **Bằng chứng:** cấu trúc repo; không có workspace file.

### ADR-002: Backend FastAPI + SQLAlchemy 2.0 async (không phải Node/Fastify)
- 2026-11-28 · Accepted · Inferred · *Thay thế đề xuất trong `docs/BACKEND_PLAN.md` (Node + Fastify + Prisma + Socket.IO)*
- **Hệ quả:** server luật chơi viết bằng Python; không dùng được cùng code TS với frontend.
- **Bằng chứng:** `app/main.py`, `app/requirements.txt`.

### ADR-003: SQLite làm database mặc định
- Accepted · Inferred. `DATABASE_URL` mặc định `sqlite+aiosqlite:///app/data/gbp.db`; có thể đổi URL nhưng chỉ SQLite được kiểm thử (driver khác chưa có trong `requirements.txt`).
- **Hệ quả:** phù hợp 1 process / quy mô nhỏ; PostgreSQL trong kế hoạch cũ **chưa** được áp dụng.

### ADR-004: Tạo schema bằng `create_all`, không migration
- Accepted (hiện trạng) · Inferred. **Rủi ro đã biết** — xem Open-01.
- **Hệ quả:** đổi cột/bảng không áp lên DB đã có; thay đổi `state_json`/`config_json` phải tương thích ngược qua validator Pydantic (tiền lệ `migrate_legacy_*` trong `schemas/ruleset.py`, `services/traveler.py`).

### ADR-005: Realtime bằng WebSocket thuần, server-authoritative, broadcast toàn bộ state
- Accepted · Inferred. Một endpoint `/ws/matches/{code}`; client gửi `{action,...}`; server xác thực lượt, tính toán, lưu rồi gửi `match:state` đầy đủ.
- **Hệ quả:** đơn giản, dễ reconnect (REST tải state + WS); nhưng trạng thái kết nối/timer in-memory ⇒ **chỉ 1 process** (Open-05). Không dùng Socket.IO/Redis như kế hoạch cũ.

### ADR-006: Lưu trận dưới dạng JSON snapshot
- Accepted · Inferred. `matches.state_json` (toàn bộ `MatchState`) + `ruleset_snapshot`; không có bảng riêng cho lượt ban/pick/kết quả.
- **Hệ quả:** replay/thống kê tương lai cần parse JSON hoặc thêm bảng (Tier 2). Sửa luật sau không ảnh hưởng trận cũ.

### ADR-007: Xác thực bằng UID Genshin + mật khẩu, JWT (cookie httpOnly + Bearer)
- Accepted · Inferred. PBKDF2-SHA256 600k vòng tự cài; JWT HS256; WS nhận token qua query/cookie; email tùy chọn; không OAuth.
- **Hệ quả:** không thu hồi token, không rate-limit (Open-09). Super admin xác định bằng `uid == SEED_ADMIN_UID`; có đường mở khóa `X-Admin-Secret`.

### ADR-008: Lớp `services/` ở frontend, mock/http chuyển bằng `VITE_API_MODE`
- Accepted · Inferred. UI/store chỉ gọi interface trong `services/types.ts`. Mock (localStorage) chỉ cho `auth` + `inventory`, phục vụ Khách và test.
- **Hệ quả:** thêm API mới = thêm vào `types.ts` + `http/*`; Khách mode lưu kho cục bộ.

### ADR-009: Triển khai production chưa được định nghĩa
- Accepted (trạng thái) · Inferred. Không Docker/CI/hướng dẫn deploy; backend không phục vụ static của frontend. Xem Open-02.

### ADR-010: Quy đổi Cost → giây phạt bằng hệ số phẳng theo mốc (milestone)
- Accepted · Inferred. Commit `03df2da` "switch cost penalty milestones to flat-rate tier multiplication".
- **Quyết định:** `calc_cost_penalty_seconds` nhân **toàn bộ** tổng Cost với `secondsPerCost` của mốc đang áp dụng (+ `bonusSeconds`), không tính lũy tiến.
- **Hệ quả:** thay đổi công thức phải đồng bộ `domain/cost.ts` + test hai phía.

### ADR-011: Logic domain nhân đôi ở TypeScript và Python; backend là nguồn đúng
- Accepted · Inferred. `cost_engine.py` ↔ `domain/cost.ts`; `split_draft_into_phases` ↔ `splitDraftIntoPhases`.
- **Hệ quả:** mọi thay đổi công thức = sửa 2 nơi + test 2 nơi. Kết quả trận chỉ do server tính.

### ADR-012: Backend đọc dữ liệu game từ `web/src/data/*.json`
- Accepted · Inferred. `app/core/config.py::WEB_DATA_DIR`, `app/data_loader.py`; dataminer ghi trực tiếp vào đó.
- **Hệ quả:** không di chuyển/đổi định dạng các file này nếu không sửa backend + test.

### ADR-013: Chuỗi giao diện tiếng Việt viết cứng, không i18n
- Superseded by ADR-019 · Inferred. Thông báo lỗi `AppError.message` hiển thị trực tiếp tới người dùng.
- **Hệ quả:** giữ tiếng Việt; i18n sẽ là thay đổi lớn (Tier 2).

### ADR-014: Thiết lập hệ thống `.ai/` và quy trình Tier 0/1/2
- 2026-11-28 · Accepted · Decided (theo yêu cầu của chủ dự án)
- **Bối cảnh:** nhiều phiên/agent làm việc trên codebase đã trưởng thành; cần ngữ cảnh chung, hạn chế quyết định kiến trúc tùy tiện.
- **Quyết định:** tạo `.ai/` (README, PROJECT_CONTEXT, ARCHITECTURE, CODING_STANDARDS, DEVELOPMENT_WORKFLOW, DECISION_LOG, TASK_TEMPLATE), `AGENTS.md` ở gốc, và `docs/PROJECT_ANALYSIS.md`. **Không** sửa code ứng dụng, không sửa `docs/ROADMAP.md`/`BACKEND_PLAN.md`/`README.md` trong lần thiết lập này.
- **Hệ quả:** tài liệu phải được giữ đồng bộ theo `DEVELOPMENT_WORKFLOW.md` §7.

### ADR-015: Đổi mốc thời gian cơ sở mỗi phòng (ải) từ 09:00 (540s) sang 10:00 (600s)
- 2026-11-28 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2)
- **Bối cảnh:** luật thi đấu cập nhật mốc tính thời gian mỗi phòng từ 9 phút sang 10 phút (`10:00 − thời gian nhập`).
- **Quyết định:** đổi `CHAMBER_BASE_SECONDS` từ `540` sang `600` ở cả backend (`app/services/cost_engine.py`, `app/schemas/match.py`, `app/schemas/ruleset.py`) và frontend (`web/src/domain/cost.ts`, `web/src/domain/ruleset.ts`, `MatchScoringPhase.tsx`); thêm bước tự migrate `chamberBaseSeconds: 540 → 600` trong `RuleSetConfig.migrate_legacy_timer_fields` để tương thích ngược với dữ liệu đã lưu trong DB.
- **Hệ quả / đánh đổi:** cho phép nhập thời gian phòng từ `00:00` đến `10:00`; các trận cũ đã lưu sẵn `chamberDiffs`/`finalScore` trong `state_json` không bị ảnh hưởng.
- **Bằng chứng / liên kết:** `app/services/cost_engine.py`, `app/schemas/match.py`, `app/schemas/ruleset.py`, `web/src/domain/cost.ts`, `web/src/features/match/MatchScoringPhase.tsx`

### ADR-016: Trang Góp ý (`/feedback`) lưu bảng `feedbacks` SQLite, bảo mật chỉ Chủ hệ thống xem được, cooldown 60s
- 2026-11-29 · Accepted · Decided (chủ dự án yêu cầu và chốt phân quyền Root Admin)
- **Bối cảnh:** cần kênh để người dùng đã đăng ký tài khoản UID Genshin gửi đóng góp, gợi ý cải tiến hệ thống về máy chủ, đồng thời đảm bảo mọi nội dung feedback chỉ Chủ hệ thống (Root Admin / `SEED_ADMIN_UID`) mới có quyền xem và xử lý (Admin giải đấu thường không có quyền quản lý feedback).
- **Quyết định:** thêm bảng `feedbacks` (`id`, `user_id`, `user_uid`, `user_display_name`, `title`, `content`, `status` ∈ `new | read | acknowledged`, `created_at`, `updated_at`) được khởi tạo qua `Base.metadata.create_all`; router `/api/feedbacks` cho phép `POST` với `get_current_user` (chỉ trả `{id, createdAt}` và kiểm tra cooldown 60 giây dựa trên `MAX(created_at)` theo `user_id`), còn `GET / PATCH / DELETE` đều bắt buộc `require_super_admin` (`user.role == "admin" and user.uid == SEED_ADMIN_UID`). Phía frontend thêm route `/feedback`, biểu mẫu `Tiêu đề ngắn + Nội dung chi tiết` cho mọi tài khoản đã đăng ký (`Player`, `Admin` thường) và chỉ mở bảng quản trị khi `user.isSuperAdmin === true`.
- **Hệ quả / đánh đổi:** tương thích ngược hoàn toàn với `gbp.db` sẵn có (bảng mới độc lập); người dùng Khách (`isGuest`), `Player` và cả `Admin` thường đều không thể đọc bất kỳ feedback nào từ server; cooldown dựa trên DB giữ hiệu lực qua restart mà không cần bộ nhớ tạm.
- **Bằng chứng / liên kết:** `app/core/deps.py`, `app/models/feedback.py`, `app/schemas/feedback.py`, `app/routers/feedbacks.py`, `web/src/features/feedback/`, `web/src/pages/FeedbackPage.tsx`

### ADR-017: Mở rộng Custom Cost vũ khí hỗ trợ luật Tự động theo Vũ khí Trấn (`mode: "signature"`) & cung mệnh C0–C6
- 2026-12-03 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2)
- **Bối cảnh:** nhiều bộ luật giải đấu cần tăng cost cuối của một vũ khí khi được trang bị cho nhân vật sở hữu trấn ở một mốc cung mệnh nhất định trở đi (hoặc khác nhau theo từng cung mệnh C0–C6), ví dụ Crimson Moon's Semblance gốc `0.5` cost tăng thành `1` cost khi Arlecchino từ `C1` trở đi cầm, nhưng người chơi có thể quên chọn hoặc chọn nhầm mức Custom Cost thủ công.
- **Quyết định:** mở rộng `WeaponCustomCost` (tương thích ngược mặc định `mode="other"`) thêm `mode: Literal["other", "signature"]`, `character_slug: str | None`, và `constellation_costs: list[float] | None` (7 giá trị cost cuối cho `C0–C6`, làm nguồn sự thật duy nhất). Khi `mode == "signature"`: bắt buộc chọn nhân vật cùng loại vũ khí (không trùng nhân vật trên cùng vũ khí, không dùng slug giới tính Nhà Lữ Hành), tự sinh ghi chú `"Trấn <Tên nhân vật>"` nếu để trống (vẫn sửa thêm được), vẫn giữ mảng `refinement_seconds` 5 phần tử (`R1–R5`). Trong trận đấu (`draft_engine.set_pick_weapon` & `WeaponPickerModal`), khi nhân vật khớp luật Trấn của vũ khí, server **tự động khóa** vào luật Trấn (từ chối `SIGNATURE_CUSTOM_COST_LOCKED` nếu cố truyền ID `"other"`), ẩn các mục `"other"` trên giao diện chọn vũ khí, và luôn gắn nhãn/ghi chú `Trấn` cho mọi cung mệnh (kể cả `C0` giữ nguyên cost gốc). Đồng thời mở rộng CSV bảng Cost Vũ khí thêm các cột `characterSlug,c0..c6` với `type="signature"` trong khi vẫn tương thích ngược với file CSV cũ.
- **Hệ quả / đánh đổi:** không cần migration SQLite vì toàn bộ trường mới có giá trị mặc định trong `config_json`/`ruleset_snapshot`; giảm sai sót trọng tài khi tính cost vũ khí trấn; logic đồng bộ ở hai nơi (`cost_engine.py` ↔ `domain/cost.ts`) đi kèm test hai phía.
- **Bằng chứng / liên kết:** `app/schemas/ruleset.py`, `app/services/cost_engine.py`, `app/services/draft_engine.py`, `web/src/domain/ruleset.ts`, `web/src/domain/cost.ts`, `web/src/features/rules/WeaponCostOverrides.tsx`, `web/src/features/rules/costCsv.ts`, `web/src/features/match/WeaponPickerModal.tsx`

### ADR-018: Đồng bộ đồng hồ Ban/Pick kiểu NTP-lite (`serverNow`), khóa nguyên tử kết nối WS & phát hiện drift (`serverEpoch`, `stateVersion`)
- 2026-12-04 · Accepted · Decided (chủ dự án xác nhận chạy 1 worker và duyệt Phương án A)
- **Bối cảnh:** Khi 2 người cùng mở trang Ban/Pick đang diễn ra, đồng hồ có thể lệch giữa 2 màn hình do (1) frontend trừ thẳng `turnDeadlineAt - Date.now()` theo đồng hồ thiết bị nên chỉ cần 1 bên lệch giờ hệ thống là hiển thị sai/âm giờ sớm, (2) race condition lúc kết nối WS trong `ws_match.py` đọc `initial_state` ngoài lock trước `connect()` khiến client bỏ lỡ broadcast hoặc bị ghi đè state cũ, và (3) kết nối half-open / chuyển tab không có `pong` timeout hoặc phát hiện drift.
- **Quyết định:** Không thay đổi schema DB hay `MatchState` trong `state_json`. Bổ sung siêu dữ liệu cấp truyền tải:
  - Backend: `RoomManager` sinh `serverEpoch` theo phiên chạy và bộ đếm `stateVersion` tăng đơn điệu theo từng phòng trong `_save_match_state` (dưới room lock); kết nối WS lấy snapshot + đăng ký `_connections[code]` nguyên tử trong `connect_and_get_state`; `broadcast_state` gửi song song có timeout 5s/socket; envelope `match:state` và `pong` trả thêm `serverNow`, `serverEpoch`, `stateVersion` (riêng `pong` echo `clientTime`); `GET /api/matches/{code}` trả `Cache-Control: no-store` và `X-Server-Time`, `X-Server-Epoch`, `X-State-Version` (expose trong CORS).
  - Frontend: thêm `web/src/lib/serverClock.ts` hiệu chuẩn độ lệch `offsetMs = serverNowMs - (t0 + rtt/2)` từ HTTP `X-Server-Time` và WS `ping/pong` (và tự điều chỉnh nếu đồng hồ máy nhảy đột ngột > 1,5s); `useCountdownSeconds` dùng `getServerNowMs()`; `useMatchSocket` chặn ghi đè ngược khi `stateVersion < lastVersion` trong cùng `serverEpoch`, đặt `pong` timeout 8s để đóng/reconnect socket half-open, tự resync qua REST nếu `pong.stateVersion` mới hơn, và gửi `ping` ngay khi quay lại tab (`visibilitychange`/`online`).
- **Hệ quả / đánh đổi:** Giữ 100% tương thích ngược với dữ liệu cũ và client `ping` cũ; đồng hồ 2 bên khớp nhau độc lập với đồng hồ hệ thống; vẫn giữ giả định 1 process/worker theo ADR-005.
- **Bằng chứng / liên kết:** `app/main.py`, `app/services/room_manager.py`, `app/routers/ws_match.py`, `app/routers/matches.py`, `web/src/lib/serverClock.ts`, `web/src/services/http/apiClient.ts`, `web/src/services/http/matchService.ts`, `web/src/features/match/useMatchSocket.ts`

### ADR-019: Hỗ trợ đa ngôn ngữ 3 thứ tiếng (`vi` / `en` / `ko`) với lõi i18n zero-dependency, dữ liệu catalog 3 ngôn ngữ & hợp đồng `errorKey`/`notice.key`
- 2026-12-08 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2; thay thế ADR-013)
- **Bối cảnh:** Ứng dụng cần phục vụ thêm người chơi quốc tế (tiếng Anh `en` và tiếng Hàn `ko`) bên cạnh tiếng Việt (`vi`), kể cả khi 2 người chơi trong cùng một phòng đấu 1v1 realtime đang chọn 2 ngôn ngữ khác nhau.
- **Quyết định:** Không thay đổi schema SQLite và không thêm thư viện i18n ngoài (giữ bundle gọn, kiểm tra đủ key tại compile-time bằng TypeScript):
  - **Dữ liệu game (`web/src/data/*.json`):** mở rộng `assets/dataminer2.py` và `assets/dataminer_weapons.py` (hỗ trợ cờ `--localize-only`) lấy tên chính thức từ `gi.yatta.moe/api/v2/{en,vi,kr}` và bổ sung trường cộng thêm `names: { vi, en, ko }` cho toàn bộ 126 nhân vật và 219 vũ khí, giữ nguyên các trường cũ để `app/data_loader.py` tương thích 100%.
  - **Hợp đồng lỗi & thông báo Backend (additive):** `AppError` (`app/core/errors.py`) nhận thêm `error_key` và `params` tùy chọn; `app_error_handler` và WS `match:error` trả kèm `errorKey`/`params` bên cạnh `code`/`message` tiếng Việt cũ; WS `match:state` `notice` trả kèm `key`/`params` bên cạnh `message`.
  - **Lõi i18n Frontend (`web/src/i18n/`):** store Zustand quản lý `locale: 'vi' | 'en' | 'ko'`, tự nhận diện `navigator.languages` (`vi* → vi`, `ko* → ko`, `en* → en`, fallback `en`), lưu lựa chọn vào `localStorage` (`gbp:v1:locale`), đồng bộ `<html lang>`, nạp thêm font `Noto Sans KR`. Bộ chọn `LanguageSwitcher` gắn trên header (`AppShell`) và trang đăng nhập (`LoginPage`). Hỗ trợ tìm kiếm đa ngôn ngữ xuyên 3 thứ tiếng trên Inventory, Rules/CSV, DualRosterGrid và WeaponPickerModal.
- **Hệ quả / đánh đổi:** Hai người chơi khác ngôn ngữ trong cùng phòng nhận lỗi/notice đúng ngôn ngữ của mình; mọi chuỗi giao diện mới phải thêm đủ 3 khóa `vi`, `en`, `ko` (được kiểm tra bởi TypeScript + `web/src/i18n/i18n.test.ts`); dữ liệu do người dùng/Admin nhập tay vào DB (tên/mô tả bộ luật, ghi chú Custom Cost, tên hiển thị, góp ý) giữ nguyên theo ngôn ngữ người nhập.
- **Bằng chứng / liên kết:** `assets/dataminer2.py`, `assets/dataminer_weapons.py`, `app/core/errors.py`, `app/services/draft_engine.py`, `app/services/room_manager.py`, `web/src/i18n/`, `web/src/components/layout/LanguageSwitcher.tsx`

### ADR-020: Hồ sơ người chơi công khai, Ảnh đại diện (Icon Genshin + Crop Canvas Data URL), Mời trận & Kênh thông báo Realtime (`/ws/notifications`)
- 2026-12-12 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2)
- **Bối cảnh:** Người dùng cần menu tài khoản/đăng xuất đồng bộ trên mọi thiết bị, chỉnh ảnh đại diện (kết hợp bộ 126 icon nhân vật Genshin và tải ảnh riêng từ máy có cắt/nén vuông), xem hồ sơ công khai của người chơi khác (kèm công tắc ẩn/hiện kho nhân vật), cũng như mời người chơi khác vào trận và nhận thông báo realtime.
- **Quyết định:** Giữ kiến trúc 1-process không thêm dependency ngoài:
  - **Avatar & Quyền riêng tư Kho:** Thêm 2 cột `avatar` (`Text | None`) và `is_inventory_public` (`Boolean`, mặc định `True`) vào `users`, kèm bước nâng cấp idempotent `ensure_legacy_schema_columns` trong `lifespan` cho DB SQLite cũ. Ảnh tải lên được cắt vuông `256×256` bằng HTML5 `<canvas>` (WebP/JPEG), kiểm tra kích thước & magic bytes (`PNG/JPEG/WEBP`) ở backend (`app/services/avatar.py`). Mọi JSON/WS chỉ trả chuỗi URL ngắn `avatarUrl` (`/characters/<slug>.png` hoặc `/api/users/<uid>/avatar?v=<hash10>` phục vụ binary `immutable`), tránh làm phình `matches.state_json`.
  - **Hồ sơ công khai (`/api/users`, `/players`, `/players/:uid`):** Tuyệt đối không trả `email`; khi `is_inventory_public == False`, ẩn `inventory` và `ownedCount` đối với người xem khác nhưng vẫn cho chủ tài khoản tự xem.
  - **Mời vào trận & Thông báo Realtime:** Thêm bảng `notifications` và `NotificationManager` (`/ws/notifications`), hỗ trợ gửi lời mời từ phòng chờ (`MatchPage`) hoặc tạo phòng & mời trực tiếp từ hồ sơ người chơi (`PublicProfilePage`) với cooldown 60s, đẩy popup lời mời nổi (`IncomingInvitePopup`) + Chuông thông báo (`NotificationBell`) và báo lại kết quả chấp nhận/từ chối cho người mời.
- **Hệ quả / đánh đổi:** Tương thích ngược 100% với `gbp.db` và `state_json` hiện có; không cần cài `Pillow`/`python-multipart` hay quản lý thư mục upload rời; `NotificationManager` giữ trạng thái online in-memory theo giả định 1 worker (ADR-005).
- **Bằng chứng / liên kết:** `app/main.py`, `app/services/avatar.py`, `app/services/notification_manager.py`, `app/routers/users.py`, `app/routers/notifications.py`, `app/routers/ws_notifications.py`, `web/src/features/profile/AvatarEditorDialog.tsx`, `web/src/features/notifications/`, `web/src/pages/PlayersPage.tsx`, `web/src/pages/PublicProfilePage.tsx`

### ADR-021: Tự động kiểm tra nhân vật mới mỗi 1 ngày, merge catalog động & thông báo toàn hệ thống (`new_characters`)
- 2026-12-21 · Accepted · Decided (chủ dự án duyệt kế hoạch Tier 2 và chọn chu kỳ 1 ngày)
- **Bối cảnh:** Danh sách nhân vật trước đây phụ thuộc hoàn toàn vào chạy tay `assets/dataminer2.py` rồi build lại frontend; người dùng không được nhắc khi có nhân vật mới để cập nhật Kho nhân vật.
- **Quyết định:** Không thêm dependency ngoài (tái sử dụng `httpx` và `asyncio`):
  - Thêm bảng `discovered_characters` (lưu metadata 3 ngôn ngữ `vi/en/ko` của nhân vật mới, icon fallback `gi.yatta.moe/assets/UI/<icon>.png`) và `catalog_sync_state` (lưu `last_checked_at`, `next_check_at`, `notified_slugs_json` bền vững qua restart).
  - Thêm cột `payload_json` (JSON nullable) vào `notifications` qua `ensure_legacy_schema_columns`; mở rộng `kind="new_characters"`, `status="added"|"dismissed"`, `action="add"|"dismiss"`.
  - Scheduler `run_character_sync_scheduler` chạy nền trong `lifespan`, mặc định `AUTO_SYNC_CHARACTERS_INTERVAL_DAYS=1` (thức dậy mỗi giờ kiểm tra `next_check_at`).
  - `data_loader.get_characters()` và frontend `domain/characters.ts::mergeDynamicCharacters` hợp nhất nhân vật động với `characters.json` tĩnh để người dùng thêm ngay vào Kho nhân vật mà không cần rebuild.
  - Bổ sung endpoint `GET/POST /api/admin/catalog-sync/*` (Super Admin) để xem trạng thái hoặc kiểm tra thủ công trước hạn.
- **Hệ quả / đánh đổi:** Tương thích ngược với `gbp.db` cũ; file `web/src/data/characters.json` tĩnh vẫn là nguồn ưu tiên khi đã chạy dataminer và commit; vẫn giữ giả định 1 worker (ADR-005).
- **Bằng chứng / liên kết:** `app/models/catalog_sync.py`, `app/services/character_sync.py`, `app/routers/admin_catalog_sync.py`, `app/data_loader.py`, `web/src/domain/characters.ts`, `web/src/features/notifications/NewCharactersPromptDialog.tsx`

### ADR-022: Đồng bộ nháp thời gian 3 ải realtime, Xin đổi lại vũ khí, Signora (-3 Cost) & Supachai (BO3)
- 2026-12-21 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2)
- **Bối cảnh:** Người chơi cần (1) thấy trực tiếp thời gian 3 ải bên kia đang gõ và thấy chữ đỏ báo sai format thay vì tự sửa số, (2) sửa lỗi IME tiếng Việt khi tìm kiếm nhân vật, (3) xin mở khóa để đổi lại vũ khí sau khi đã khóa, và (4) có thêm 2 tùy chọn luật thi đấu đặc biệt: **Signora** (`-3` Cost, 1 lần/trận/bên) và **Supachai** (BO3 chọn lại 1 nhân vật bất kỳ kể cả bị Ban/Pick trước, 1 lần duy nhất/bên).
- **Quyết định:** Giữ tương thích ngược 100% với `state_json` và `config_json` cũ thông qua giá trị mặc định:
  - `RuleSetConfig` thêm `enableSignora: bool = False`, `enableSupachai: bool = False`.
  - `SideState` thêm `draftChambers`, `signoraUsedThisGame`, `supachaiUsedThisGame`, `supachaiCharacterSlug`; `MatchState` thêm `weaponUnlockRequest`, `signoraUsedUserIds`, `supachaiUsedUserIds`.
  - Mở rộng WS `/ws/matches/{code}` thêm `update_chamber_draft`, `request_weapon_unlock`, `respond_weapon_unlock`, `cancel_weapon_unlock_request`, `use_signora`, và cờ `useSupachai` trên `draft_pick_or_ban`.
  - `InventoryFilters.tsx` tách state gõ khỏi URL `useSearchParams` khi đang IME composition (`onCompositionStart`/`onCompositionEnd` + debounce 150ms) và `normalizeSearchText` chuẩn hóa `NFC` trước `NFD`.
- **Hệ quả / đánh đổi:** Bộ luật cũ không bị ảnh hưởng; cả 2 tính năng Signora/Supachai đều do backend kiểm soát giới hạn 1 lần/trận/bên và tính điểm authoritatively.
- **Bằng chứng / liên kết:** `app/schemas/ruleset.py`, `app/schemas/match.py`, `app/services/draft_engine.py`, `app/services/room_manager.py`, `web/src/features/match/MatchScoringPhase.tsx`, `web/src/features/match/PostDraftTeamsStage.tsx`, `web/src/features/match/DraftStage.tsx`, `web/src/features/inventory/InventoryFilters.tsx`

### ADR-023: Thể thức Giải Đấu 3v3 (BETA) — 6 người chơi, Snake Draft 50 bước, phân bổ 3 phòng × 8 NV & Cost phẳng 5s
- 2026-12-26 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2, gắn nhãn BETA)
- **Bối cảnh:** Bên cạnh thể thức 1v1 (`BO1` / `BO3`), giải đấu cần thể thức `3v3` (2 đội × 3 thành viên, 24 nhân vật/đội, 3 phòng thi đấu gồm nửa trên/dưới, không giới hạn trần mốc Cost, mặc định `1 cost = 5s`).
- **Quyết định:** Thiết kế hoàn toàn cộng thêm (additive), tương thích ngược 100% với `BO1`/`BO3` và gắn nhãn **`BETA`** trên toàn bộ UI hiển thị thể thức `3v3`:
  - **Model & Schema:** Thêm cột tùy chọn `matches.participant_user_ids` (tự nâng cấp qua `ensure_legacy_schema_columns`) để cả 6 người chơi thấy trận trong lịch sử. Mở rộng `MatchFormat = Literal["bo1", "bo3", "3v3"]`, thêm `TeamMemberSlot`, `SideState.members`, `MatchPickSlot.{assigned_member_index, is_owned_by_member}`, `MatchSummaryResponse.{blue_players, red_players}`.
  - **Snapshot 3v3:** `apply_3v3_ruleset_defaults` giữ nguyên bảng Cost từng NV/VK và Custom Cost/Trấn từ bộ luật được chọn; tự nạp Snake Draft 50 bước (`B: Xanh 1 → Đỏ 1`, `P: Xanh 1 → Đỏ 2 → (Xanh 2 → Đỏ 2)×11 → Xanh 1`), xóa `milestones` về `[]` và đặt `base_seconds_per_cost = 5.0`, nâng `weapon_phase_seconds` lên `240s` nếu bộ luật gốc ≤ 120s.
  - **Quyền hạn & Bể Draft:** 6 ghế thật (Phòng 1 là Đội trưởng). Chỉ Đội trưởng thực hiện Ban/Pick, Hover, Undo, sắp xếp lại 24 NV, Khóa vũ khí, Signora và nộp điểm 3 phòng. Draft từ toàn bộ nhân vật game; Nhà Lữ Hành nam/nữ tính là 1 (gộp theo nguyên tố), 2 đội được chọn chung nếu khác hệ, mỗi đội tối đa 3 hệ Main khác nhau.
  - **Chia phòng & Chấm điểm:** Trong `weapon_phase`, kéo thả tự do giữa 24 slot → ánh xạ `0..7 → Phòng 1`, `8..15 → Phòng 2`, `16..23 → Phòng 3`, tự đồng bộ cung mệnh C0–C6, level, `is_owned_by_member`, Cost nhân vật và **Cost vũ khí trấn** theo kho tài khoản thành viên nhận phòng; nhân vật không sở hữu hiển thị xám + chữ đỏ `"Không có"`. Trong `scoring`, thành viên ghế 2/3 sửa nháp độc lập từng phòng (`draft_chambers` merge theo `slot_index`), tổng điểm đội = `(Tổng Cost × 5s) + Tinh luyện + Overtime + Tổng 3 phòng` (thấp hơn thắng).
- **Hệ quả / đánh đổi:** Không ảnh hưởng bất kỳ trận `BO1`/`BO3` cũ/mới; `Pause on disconnect` trong `drafting` chỉ kích hoạt khi Đội trưởng mất kết nối để tránh gián đoạn do thành viên ghế 2/3 rớt mạng tạm thời.
- **Bằng chứng / liên kết:** `app/models/match.py`, `app/schemas/ruleset.py`, `app/schemas/match.py`, `app/services/draft_engine.py`, `app/services/room_manager.py`, `app/routers/{matches,users,notifications}.py`, `web/src/features/match/Team3v3RosterGrid.tsx`, `web/src/features/match/PostDraftTeamsStage.tsx`, `web/src/features/match/MatchLobbyPhase.tsx`

### ADR-024: Hệ thống thời gian riêng 3v3, tạm dừng khi bất kỳ thành viên ngắt kết nối, tự đẩy về trận (3v3 & 1v1) và Check Cost
- 2026-12-29 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2; cập nhật chính sách pause 3v3 của ADR-023)
- **Bối cảnh:** Chế độ 3v3 cần nhiều thời gian bàn bạc chiến thuật hơn 1v1; khi 1 trong 6 người bị rớt mạng không được huỷ trận mà phải tạm dừng và đẩy họ về lại đúng phòng trận ngay khi kết nối lại (áp dụng cả 1v1); người chơi cần công cụ Check Cost trực tiếp cả trong phòng trận và ngoài trận.
- **Quyết định:** Thiết kế cộng thêm (additive), không cần migration SQLite:
  - **Thời gian riêng 3v3:** Thêm `Team3v3TimerConfig` (`team_3v3_timers` trên `RuleSetConfig`) độc lập hoàn toàn với 1v1; mặc định Ban `120s`, Pick `150s`, Thời gian gốc đội `400s`, Giới hạn âm xử thua `900s`, Chia phòng & Vũ khí `900s` (nâng trần `weapon_phase_seconds` lên `1800s`). `apply_3v3_ruleset_defaults` luôn nạp từ `team_3v3_timers` vào snapshot trận `3v3`.
  - **Tạm dừng & Sửa lỗi 404 khi pause:** Sửa lỗi `RoomManager.get_state()` trả `None` khi `state.paused == True`. Mở rộng `disconnect_and_notify` & `connect_and_get_state` tạm dừng trận khi **bất kỳ người chơi ngồi ghế nào** (6 người 3v3 / 2 người 1v1) mất kết nối ở cả `drafting` lẫn `weapon_phase`, lưu `paused_disconnected_players` + `paused_remaining_seconds` và chặn thao tác thay đổi đội hình/lượt với `409 MATCH_PAUSED` (giữ chat đội/ping/refresh_inventory).
  - **Tự đẩy về trang trận:** Thêm `GET /api/me/active-match` và đính kèm `activeMatch` trong `notification:hello` của `/ws/notifications`. Frontend hook `useActiveMatchRedirect` tự điều hướng ngay về `/match/{code}` khi `!activeMatch.isConnected`; nếu `isConnected === true` (đang mở tab phụ), chỉ hiện banner nhắc quay lại phòng.
  - **Check Cost:** Bổ sung `web/src/features/cost/{PlayerInventoryCostTable,CostSimulatorPanel,CostCheckerDialog}.tsx` tích hợp vào `MatchPage`, `RuleSetViewer`, `InventorySummary`, `PublicProfilePage`, và hiển thị thêm Cost cạnh cung mệnh trong popover hover của `Team3v3RosterGrid`.
- **Hệ quả / đánh đổi:** Giữ 100% tương thích ngược với dữ liệu `config_json`/`state_json` cũ; vẫn theo giả định 1 worker (ADR-005).
- **Bằng chứng / liên kết:** `app/schemas/{ruleset,match}.py`, `app/services/room_manager.py`, `app/routers/{matches,ws_notifications}.py`, `web/src/domain/ruleset.ts`, `web/src/features/match/useActiveMatchRedirect.ts`, `web/src/features/cost/`, `web/src/features/match/Team3v3RosterGrid.tsx`

### ADR-025: Trang Cài đặt (`/settings`), mở rộng chỉnh sửa hồ sơ & đổi mật khẩu, Header biểu tượng sổ xuống
- 2027-01-01 · Accepted · Decided (chủ dự án yêu cầu và duyệt kế hoạch Tier 2)
- **Bối cảnh:** Menu người dùng cần lối vào trang Cài đặt riêng tách biệt khỏi trang Kho nhân vật (`/profile`) để quản lý đầy đủ tên hiển thị, email, mật khẩu, ảnh đại diện và các tùy chọn cá nhân (ngôn ngữ, giao diện, âm thanh, thông báo, chế độ kho mặc định). Thanh Header Desktop cũ hiển thị nhiều chữ khá dài; cần thu gọn thành hàng icon sắc nét có hoạt ảnh sổ xuống hiển thị đầy đủ logo và tên khi di chuột.
- **Quyết định:** Thiết kế hoàn toàn cộng thêm (additive), **không đổi schema DB SQLite** và **không cài thêm dependency ngoài**:
  - **API Backend (`app/schemas/auth.py`, `app/routers/auth.py`):** Mở rộng `PATCH /api/auth/me` hỗ trợ cập nhật `display_name` (2–30 ký tự) và `email` (tùy `REQUIRE_EMAIL`, kiểm tra trùng `409 EMAIL_TAKEN` với tài khoản khác); thêm endpoint `POST /api/auth/change-password` bắt buộc xác thực mật khẩu hiện tại và từ chối mật khẩu mới trùng mật khẩu cũ. Trả kèm `errorKey` cho cả 3 ngôn ngữ.
  - **Trang Cài đặt (`/settings`) & `UserMenu`:** Thêm mục **Cài đặt** vào `UserMenu` (dropdown & mobile drawer). `SettingsPage` gồm 2 tab: **Hồ sơ cá nhân** (ảnh đại diện tái sử dụng `AvatarEditorDialog`, tên hiển thị, email, công tắc công khai kho, đổi mật khẩu; UID chỉ đọc) và **Cài đặt cá nhân** (ngôn ngữ `vi/en/ko`, kiểu Header Desktop `hover | expanded`, giảm hiệu ứng chuyển động `data-reduced-motion`, âm thanh cảnh báo lượt/5 giây cuối/lời mời bằng Web Audio API, bật/tắt popup nổi lời mời trận đấu, chế độ mở Kho nhân vật mặc định).
  - **Header Desktop (`AppShell.tsx`, `NavIcons.tsx`):** Mặc định thu gọn thành Logo + dãy nút icon `40×40px` (`h-14`). Khi di chuột/focus vào vùng Header hoặc thanh điều hướng, một khay kính mờ `position: absolute; top: 100%` sổ xuống mượt mà (Zero CLS) hiển thị đầy đủ Logo + tên thương hiệu + tagline và Icon + tên tất cả các mục điều hướng (đóng khi rời chuột sau 140ms, nhấn `Escape` hoặc chuyển trang; hỗ trợ chế độ `expanded` trong Cài đặt cá nhân).
- **Hệ quả / đánh đổi:** Giữ 100% tương thích ngược với dữ liệu người dùng và mọi route hiện có; âm thanh dùng Web Audio API tổng hợp nhẹ nên không cần quản lý file mp3; cài đặt trải nghiệm cá nhân lưu cục bộ qua `localStorage` (`gbp:v1:preferences`).
- **Bằng chứng / liên kết:** `app/schemas/auth.py`, `app/routers/auth.py`, `app/tests/test_auth_and_roles.py`, `web/src/components/layout/{NavIcons,AppShell,UserMenu}.tsx`, `web/src/features/settings/`, `web/src/lib/sound.ts`, `web/src/pages/SettingsPage.tsx`

### ADR-026: Chuẩn hóa toàn bộ báo lỗi theo Error Code (`[ERROR_CODE]`) và ẩn chi tiết kỹ thuật nội bộ
- 2027-01-01 · Accepted · Decided (chủ dự án yêu cầu và duyệt Phương án A)
- **Bối cảnh:** Khi mất kết nối hoặc gặp lỗi proxy/máy chủ, ứng dụng trước đây hiển thị thông báo kỹ thuật nội bộ (`"Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra server Python đã chạy chưa."`), một số lỗi HTTP non-JSON bị gộp chung `HTTP_ERROR`, `ws_match` rò rỉ `str(exc)` ra client, và UI chưa hiển thị Error Code thống nhất.
- **Quyết định:**
  - **Backend (`app/main.py`, `app/routers/ws_match.py`):** Bổ sung `errorKey` cho `VALIDATION_ERROR` (422); thêm handler `StarletteHTTPException` trả `HTTP_<status>` và catch-all `Exception` trả `500 INTERNAL_SERVER_ERROR` (ghi log server, không lộ traceback). Trong `ws_match.py`, không gửi `str(exc)` ra client mà trả `WS_SERVER_ERROR` với `errorKey="error.ws.serverError"`.
  - **Frontend (`services/types.ts`, `services/http/apiClient.ts`, `i18n/errors.ts`, `authStore.ts`, `useMatchSocket.ts`, `HomePage.tsx`):** Mở rộng `ServiceError` thêm `status?`. `apiClient` ném `ERR_NETWORK` (mất kết nối), `HTTP_<status>` (non-JSON error), `INVALID_RESPONSE` (2xx non-JSON). Mọi lỗi hiển thị qua `formatErrorDisplay(code, message)` theo chuẩn **`[ERROR_CODE] <mô tả đa ngôn ngữ>`** (lỗi lạ không phải `ServiceError` trả `[UNKNOWN_ERROR]`).
  - **Đa ngôn ngữ (`vi`/`en`/`ko`):** Thay `error.network` loại bỏ hoàn toàn từ khóa kỹ thuật `"Backend"`/`"Python"`, bổ sung `error.internalServer` và `error.invalidResponse`, làm sạch `error.ws.serverError`.
- **Hệ quả / đánh đổi:** 100% lỗi HTTP/WS/mạng/UI đều có mã tra cứu chuẩn hóa, bảo mật hơn (không rò rỉ stack trace / chi tiết Python) và thân thiện hơn cho người dùng cuối.
- **Bằng chứng / liên kết:** `app/main.py`, `app/routers/ws_match.py`, `app/tests/test_i18n_contracts.py`, `web/src/services/{types.ts,http/apiClient.ts,http/apiClient.test.ts}`, `web/src/i18n/{errors.ts,index.ts,i18n.test.ts,locales/*/common.ts}`, `web/src/features/auth/authStore.ts`, `web/src/features/match/useMatchSocket.ts`, `web/src/pages/HomePage.tsx`

## Câu hỏi còn mở (chờ chủ dự án quyết định — **agent không tự quyết**)

| ID | Câu hỏi | Vì sao quan trọng | Đề xuất tham khảo (chưa áp dụng) |
|---|---|---|---|
| Open-01 | Có đưa migration (vd. Alembic) vào không? | Mọi thay đổi schema đang không áp được lên DB có sẵn | Thêm Alembic khi có thay đổi schema tiếp theo |
| Open-02 | Mục tiêu triển khai production (host, DB, 1 hay nhiều worker, reverse proxy, HTTPS)? | Quyết định `COOKIE_SECURE`, CORS, DB engine, scale | Chốt trước khi mở cho người ngoài |
| Open-03 | Xử lý `docs/ROADMAP.md` & `docs/BACKEND_PLAN.md` đã lỗi thời: viết lại / chuyển vào `docs/archive/` / thêm banner "superseded"? | Agent đọc nhầm sẽ làm theo kế hoạch Node/Postgres không còn hiệu lực | Thêm banner superseded + trỏ tới `.ai/ARCHITECTURE.md`; viết ROADMAP mới theo hiện trạng |
| Open-04 | **Xác nhận hướng điểm:** code & README quy định *tổng điểm thấp hơn thắng*, trong đó điểm ải = `09:00 − thời gian nhập` (nhanh hơn ⇒ điểm ải **cao hơn**). Đây có phải ý đồ luật chơi không? | Nếu ngược ý đồ, ảnh hưởng toàn bộ kết quả trận | Chỉ xác nhận; test hiện hành đang khẳng định hành vi này (`_resolve_game_winner`, `_compute_final_score`) |
| Open-05 | Có cần chạy nhiều worker/instance? | State/timer in-memory sẽ hỏng | Giữ 1 worker; nếu cần scale → thiết kế lại room manager (Tier 2) |
| Open-06 | Thêm CI (GitHub Actions: pytest + pnpm lint/typecheck/test/build)? | Hiện không có kiểm tra tự động | Workflow tối giản chạy 4 lệnh baseline |
| Open-07 | Ưu tiên lộ trình tính năng cộng đồng (hồ sơ công khai, thống kê thắng/thua, lịch sử trận, giải đấu…) | Quyết định schema/API mới (dữ liệu hiện nằm trong `state_json`) | Bắt đầu từ lịch sử trận + thống kê, cần ADR về bảng chuẩn hóa |
| Open-08 | Chính sách line ending (LF/CRLF) & thêm `.editorconfig`/`.gitattributes`? | Diff nhiễu, merge conflict | `.gitattributes` `* text=auto`; chỉ thêm khi được duyệt |
| Open-09 | Củng cố bảo mật: guard "production" cho secret mặc định, rate-limit, thu hồi token, bỏ token khỏi query WS, không trả `{exc}` thô | Rủi ro khi mở công khai | Xử lý theo từng task riêng, mỗi cái một ADR |
| Open-10 | Ghim phiên bản Python/Node (venv đang 3.14; README nói 3.11+) | Tái lập môi trường | Thêm `.python-version`/`engines` khi duyệt |

_Cập nhật lần cuối: 2027-01-01 (thêm ADR-026: chuẩn hóa Error Code [ERROR_CODE] và ẩn chi tiết kỹ thuật Backend/Python)._
