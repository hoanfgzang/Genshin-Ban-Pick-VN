# ARCHITECTURE

Mô tả kiến trúc **hiện tại**. Số liệu chi tiết, rủi ro và bằng chứng: `../docs/PROJECT_ANALYSIS.md`. Quyết định đã chốt: `DECISION_LOG.md`.

## 1. Tổng quan

```mermaid
flowchart LR
  subgraph Browser["web/ (React SPA, Vite)"]
    P["pages/"] --> F["features/*"]
    F --> ST["zustand stores"]
    F --> D["domain/ (TS thuần)"]
    F --> SV["services/ (types + http | mock)"]
    F --> WSH["useMatchSocket (WebSocket)"]
  end
  subgraph Server["app/ (FastAPI, 1 process)"]
    R["routers/"] --> SVC["services/"]
    WSR["routers/ws_match"] --> RM["room_manager"]
    RM --> DE["draft_engine (hàm thuần)"]
    SVC --> CE["cost_engine, traveler"]
    R --> M["models/ (SQLAlchemy)"]
    RM --> M
    SCH["schemas/ (Pydantic, camelCase)"]
  end
  DB[("SQLite app/data/gbp.db")]
  JSON[["web/src/data/*.json"]]
  SV -- "HTTP /api/*" --> R
  WSH -- "WS /ws/matches/{code}" --> WSR
  M --> DB
  SVC -- "data_loader" --> JSON
  D --- JSON
```

- Hai ứng dụng độc lập trong một repo: **không** có package dùng chung, **không** monorepo tool. Hợp đồng giữa chúng là JSON camelCase.
- Dev: Vite (5173) proxy `/api`, `/ws` → uvicorn (8000). Production: chưa định nghĩa (ADR-009).

## 2. Backend (`app/`)

Phân lớp: **router (mỏng) → service (nghiệp vụ) → model (ORM)**; `schemas` là hợp đồng I/O.

| Thành phần | Vai trò | Lưu ý |
|---|---|---|
| `main.py` | `create_app(db_engine, session_factory)`; lifespan; CORS; handler lỗi (`AppError`, `RequestValidationError`, `StarletteHTTPException` → `HTTP_<status>`, catch-all `Exception` → `500 INTERNAL_SERVER_ERROR`); seed admin + ruleset mặc định | Tests tiêm engine tạm — giữ chữ ký này |
| `core/config.py` | `Settings` (pydantic-settings, `app/.env`), `ROOT_DIR/APP_DIR/DATA_DIR/WEB_DATA_DIR` | `get_settings()` có `lru_cache` |
| `core/database.py` | `Base`, `create_engine_and_session`, `get_db` | async SQLAlchemy |
| `core/deps.py` | `get_optional_user`, `get_current_user`, `require_admin`, `require_super_admin`, `require_super_admin_or_secret` | Role đọc từ DB |
| `core/errors.py` | `AppError` (kèm `error_key`, `params` tùy chọn cho i18n) + helper `unauthorized/forbidden/bad_request/not_found/conflict` | Dùng helper này, không tự `HTTPException` |
| `core/security.py` | PBKDF2 hash, JWT encode/decode | |
| `models/` | `User`, `UserCharacter`, `RuleSet`, `Match`, `Feedback`, `Notification` | Match giữ `state_json` + `ruleset_snapshot` |
| `schemas/` | `CamelModel` (alias camelCase, `populate_by_name`) | Thêm field = đổi hợp đồng với `web/src/services/types.ts` |
| `services/draft_engine.py` | **Toàn bộ luật trận**, hàm thuần `MatchState → MatchState` | 1521+ dòng — vùng nhạy cảm |
| `services/room_manager.py` | Singleton `room_manager`: kết nối WS, khóa theo phòng, timer, lưu DB, broadcast, pause/resume (6 ghế 3v3 & 2 ghế 1v1 ở `drafting`/`weapon_phase`), `find_active_match_for_user` | Trạng thái in-memory, 1 process |
| `services/notification_manager.py` | Singleton `notification_manager`: kết nối WS `/ws/notifications` theo `user_id`, trạng thái online & đẩy lời mời realtime | Trạng thái in-memory, 1 process |
| `services/avatar.py` | Validate `char:<slug>` / Data URL ảnh (`PNG/JPEG/WebP` magic bytes), sinh `avatarUrl` & decode ảnh nhị phân | Phục vụ qua `GET /api/users/{uid}/avatar` |
| `services/cost_engine.py` | Cost (nhân vật, vũ khí, vũ khí trấn theo C0–C6), giây tinh luyện, phạt theo milestone, điểm 3 ải | |
| `services/traveler.py` | Chuẩn hóa slug/kho Traveler, migration cost cũ | |
| `data_loader.py` | Đọc `web/src/data/*.json` | Coupling backend → thư mục web |

### Luồng một action WebSocket

```mermaid
sequenceDiagram
  participant C as Client
  participant W as ws_match
  participant RM as room_manager.handle_action
  participant DE as draft_engine
  participant DB as matches.state_json
  C->>W: {"action": "draft_pick_or_ban", ...}
  W->>W: xác thực user (token query/cookie), khách bị chặn
  W->>RM: handle_action(code, user, payload)
  RM->>RM: lock theo phòng; load Match + MatchState
  RM->>DE: hàm thuần theo action
  DE-->>RM: MatchState mới (hoặc AppError)
  RM->>DB: lưu state_json, status, người chơi, winner
  RM->>RM: đồng bộ timer
  RM-->>C: broadcast {"type":"match:state","state":...,"serverNow","serverEpoch","stateVersion","notice":?} tới cả phòng (song song)
```

- Lỗi nghiệp vụ → `AppError` → gửi lại **chỉ người gửi** `{"type":"match:error","code","message","errorKey"?:,"params"?:}`.
- Broadcast `notice` (khi có) gồm `{"tone","message","key"?:,"params"?:}` để mỗi client tự dịch theo ngôn ngữ của mình.
- Client nhận `match:state` luôn là **toàn bộ state** (không phải diff).

### State machine trận

`lobby → drafting → weapon_phase → scoring → between_games (BO3) → finished`. `drafting` có timer lượt/forfeit; `weapon_phase` có timeout riêng. Timer được hẹn trong `room_manager._sync_phase_timer`, và cũng được "bắt kịp" khi `get_state` thấy deadline đã qua (phòng trường hợp server khởi động lại).

### Danh mục action WS

`select_side`, `refresh_inventory`, `set_ready`, `choose_next_side`, `draft_hover`, `draft_pick_or_ban` (hỗ trợ `useSupachai`), `undo_draft_step`, `request_undo`, `respond_undo`, `cancel_undo_request`, `set_weapon`, `set_character_custom_cost`, `reorder_lineup`, `lock_weapons`, `use_signora`, `request_weapon_unlock`, `respond_weapon_unlock`, `cancel_weapon_unlock_request`, `update_chamber_draft`, `submit_scores`, `ping`. Thêm/đổi action = đổi giao thức (Tier 2) → cập nhật cả `room_manager`, `useMatchSocket`/UI, test WS, và mục này.

## 3. Frontend (`web/src/`)

| Lớp | Thư mục | Quy tắc phụ thuộc |
|---|---|---|
| Trang | `pages/` | ghép feature; không chứa logic nghiệp vụ lớn |
| Tính năng | `features/{auth,feedback,inventory,match,notifications,profile,rules,settings}` | UI + store + logic riêng của tính năng |
| UI nền | `components/ui` (`UserAvatar`, `Dialog`, …), `components/layout` (`LanguageSwitcher`, `NavIcons`, `NotificationBell`, `UserMenu`) | `components/ui` không import từ `features/` |
| Đa ngôn ngữ | `i18n/` (`store`, `useT`, `catalog`, `errors`, `locales/{vi,en,ko}`) | zero-dependency Zustand store; `locales/vi` là nguồn chuẩn kiểu cho `en` và `ko` |
| Domain | `domain/` | **TS thuần**: không import React/DOM/`services`/`i18n` |
| Services | `services/` | `types.ts` (interface + DTO) → `http/*` hoặc `mock/*`; chỉ `services/` gọi `fetch` |
| Hạ tầng | `lib/` (`cn`, `storage`), `config/brand.ts` | |

- **Routing:** `router.tsx` — `/login`, `/register`; trong `AppShell`: `/`, `/rules`, `/lobby`, `/players`, `/players/:uid`, `/feedback`, `/settings`, `/match/:code`, `/admin/users`, `/profile` (ProtectedRoute), `*`. `AppShell` gắn thêm `useActiveMatchRedirect()` gọi `GET /api/me/active-match` và lắng nghe `notification:hello.activeMatch` để đẩy người chơi đang rớt mạng về lại `/match/:code` (hoặc hiện banner khi đang mở tab trận song song). Desktop Header mặc định thu gọn dạng logo/icon và sổ xuống khay tên đầy đủ khi hover (`headerDisplayMode` trong `preferencesStore`).
- **Auth:** `authStore` (zustand) gọi `authService`. Token: `localStorage`/`sessionStorage` + cookie httpOnly; request gửi Bearer + `credentials: 'include'`.
- **Match:** `useMatchSocket(code)` tải state qua REST (`cache: 'no-store'`, đọc header `X-Server-Time`) rồi mở WS (kết nối & lấy snapshot nguyên tử dưới room lock), tự reconnect (1,5s), gửi `ping` kèm `clientTime` ngay khi mở và mỗi 20s (có `pong` timeout 8s chống half-open, tự resync khi `pong.stateVersion` lệch hoặc khi quay lại tab `visibilitychange`/`online`), lọc bỏ `match:state` cũ theo `(serverEpoch, stateVersion)`. `useCountdownSeconds(deadlineIso)` đếm ngược dựa trên `getServerNowMs()` (`lib/serverClock.ts`, bù lệch đồng hồ server ↔ client kiểu NTP-lite).
- **Mock:** `VITE_API_MODE=mock` → chỉ `auth` + `inventory` dùng localStorage. Các service còn lại luôn HTTP.
- **Alias:** `@/` → `web/src/`.

## 4. Hợp đồng frontend ↔ backend

| Phía FE | Phía BE | Ghi chú |
|---|---|---|
| `services/types.ts` (`MatchState`, `SideState`, …) | `schemas/match.py` | camelCase qua `CamelModel`. **Đổi một bên phải đổi bên kia** |
| `domain/ruleset.ts` (`RuleSetConfig`) | `schemas/ruleset.py` | BE có validator migrate dữ liệu cũ — giữ tương thích |
| `domain/inventory.ts` | `schemas/inventory.py` | level ∈ {90,95,100}, C ∈ 0..6 (cả CHECK constraint DB) |
| `services/http/*` | `routers/*` | `ServiceError(code, message, errorKey?, params?)` ← body `{code, message, errorKey?, params?}`; `PATCH /api/auth/me` (tên, email, avatar, quyền riêng tư kho), `POST /api/auth/change-password`; `GET /api/me/active-match` trả `ActiveMatchInfo \| null` |
| WS message `match:state / match:error / pong` | `ws_match.py`, `room_manager` | Envelope `match:state` & `pong` đính kèm `serverNow`, `serverEpoch`, `stateVersion` (+ `clientTime` trên `pong`), `notice` kèm `key`/`params`, `match:error` kèm `errorKey`/`params`; `GET /api/matches/{code}` trả `Cache-Control: no-store` và `X-Server-Time / X-Server-Epoch / X-State-Version` |

## 5. Dữ liệu & lưu trữ

| Bảng | Khóa/Ràng buộc | Ghi chú |
|---|---|---|
| `users` | `id` UUID, `uid` unique, `email` unique nullable | `role` ∈ player/admin; `avatar` (`char:<slug>` hoặc Data URL), `is_inventory_public` (mặc định `1`, tự nâng cấp qua `ensure_legacy_schema_columns`) |
| `user_characters` | PK `(user_id, character_slug)`; CHECK C 0..6, level ∈ 90/95/100 | `PUT inventory` xóa-rồi-chèn |
| `rulesets` | `id` UUID | `config_json`; luôn còn ≥1 bộ; đúng 1 default (xử lý trong router) |
| `matches` | `id` UUID, `code` unique | `state_json` (toàn bộ `MatchState`), `ruleset_snapshot`, `host/blue/red_user_id`, `participant_user_ids` (dạng `,id1,...,id6,` cho 3v3, tự thêm qua `ensure_legacy_schema_columns`) |
| `feedbacks` | `id` UUID, `user_id` indexed | `title`, `content`, `status` ∈ `new/read/acknowledged`; cooldown 60s theo `created_at` |
| `notifications` | `id` UUID, `recipient_user_id` & `sender_user_id` indexed | `kind` = `match_invite` \| `new_characters`, `match_code`, `payload_json`, `status` ∈ `pending/accepted/declined/added/dismissed`, `is_read`; cooldown 60s mỗi cặp `(match_code, target)` |
| `discovered_characters` | `slug` PK, `char_id` unique indexed | Lưu metadata 3 ngôn ngữ nhân vật mới phát hiện từ `gi.yatta.moe`, ghép động với `characters.json` |
| `catalog_sync_state` | `id` PK (`"characters"`) | `last_checked_at`, `next_check_at`, `last_status`, `last_error`, `last_found_count`, `notified_slugs_json` (chu kỳ mặc định 1 ngày) |

- Bảng tạo bằng `create_all`; **không migration**. Đổi cột = DB cũ không tự cập nhật (ADR-004, Open-01).
- Thay đổi shape của `state_json`/`config_json` phải **đọc được dữ liệu cũ** (Pydantic default / `model_validator(mode="before")`).

## 6. Bất biến cần giữ (đừng phá)

1. Kết quả trận **do server tính** từ snapshot luật + kho đã chụp; không tin điểm từ client.
2. `MatchState` bất biến theo kiểu "copy rồi sửa" (`model_copy(deep=True)`); mọi thay đổi trạng thái đi qua `draft_engine` rồi `room_manager` lưu + broadcast, dưới **lock theo phòng**.
3. Luật của trận lấy từ `ruleset_snapshot` lúc tạo; sửa/xóa RuleSet sau đó **không** ảnh hưởng trận đang diễn ra.
4. Cung mệnh/level của người chơi được lấy từ kho (và chụp vào `ownedCharacters`), không nhập tay trong trận.
5. Traveler: kho dùng slug giới tính; trong trận dùng slug nguyên tố; luôn qua `traveler.py`.
6. `AppError` luôn trả `message` tiếng Việt (fallback) kèm `errorKey`/`params` (không lộ chi tiết nội bộ); catch-all `500` trả `INTERNAL_SERVER_ERROR`, lỗi WS ngoài ý muốn trả `WS_SERVER_ERROR`; frontend luôn hiển thị qua `formatErrorDisplay` dạng `[ERROR_CODE] <mô tả đa ngôn ngữ>`.
7. `web/src/data/*.json` được **cả backend đọc** — đổi tên/đường dẫn/format phải sửa `config.py`, `data_loader.py`, test.
8. `create_app(db_engine=..., session_factory=...)` và `room_manager.bind_session_factory` là điểm tiêm của test — không đổi chữ ký tùy tiện.

## 7. Vùng nhạy cảm (Tier 2 mặc định — cần kế hoạch + chấp thuận)

| Vùng | Lý do |
|---|---|
| `app/services/draft_engine.py`, `room_manager.py` | Toàn bộ luật & đồng bộ realtime; nhiều ca biên (timer, undo, BO3, Traveler) |
| `app/services/cost_engine.py` ↔ `web/src/domain/cost.ts` | Công thức trùng 2 nơi, ảnh hưởng điểm thắng/thua |
| `app/schemas/*` ↔ `web/src/services/types.ts` | Hợp đồng FE/BE |
| `app/models/*`, `create_all`, `state_json`/`config_json` | Không có migration |
| `app/core/security.py`, `deps.py`, cookie/JWT, `ws_match` auth | Bảo mật |
| `app/core/config.py` (mặc định), `.env.example` | Ảnh hưởng triển khai |
| `web/src/data/*.json`, `assets/dataminer*.py` | Dữ liệu sinh tự động, backend phụ thuộc |
| `web/src/features/match/*` (file >500 dòng) | UI phức tạp, có test snapshot-like theo hành vi |

## 8. Hạn chế đã biết (không phải việc cần "sửa tiện thể")

Một tiến trình; không migration; không CI; token WS ở query string; không rate-limit; JWT không thu hồi. Danh sách đầy đủ: `../docs/PROJECT_ANALYSIS.md` §13. Chỉ xử lý khi có task riêng được duyệt.

_Cập nhật lần cuối: 2027-01-01 (chuẩn hóa Error Code HTTP/WS/UI [ERROR_CODE] và catch-all INTERNAL_SERVER_ERROR — ADR-026)._
