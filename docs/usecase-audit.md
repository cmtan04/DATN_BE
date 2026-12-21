# Use-Case-by-Use-Case Audit — Backend API (`be-datn`)

- **Repository**: `CODE/be-datn`
- **Audit Date**: `2026-12-21` (Post-CMS/FE UI Finalization Review; branch `004-uc04-booking-payment` @ `eed72d0`; no runtime mock data in `be-datn`)
- **Reference Specs**:
  - `Báo cáo/Tuần 4/Tuan_04_Phan_tich_yeu_cau_SRS.md` (§4, `UC-01.1`–`UC-10.4`)
  - `Báo cáo/Tuần 5/Tuan_05_Thiet_ke_he_thong.md`
- **Gap Index**: `CODE/be-datn/docs/gap-analysis.md`

## Summary Counts

| Status | Count | Use Cases |
| :--- | :---: | :--- |
| **`PASS`** | **24** | `UC-01.1`–`UC-01.7`, `UC-02.1`–`UC-02.4`, `UC-03.1`–`UC-03.5`, `UC-04.1`–`UC-04.5`, `UC-05.1`–`UC-05.3` |
| **`PARTIAL`** | **12** | `UC-06.1`, `UC-06.2`, `UC-06.4`, `UC-07.1`, `UC-07.2`, `UC-07.3`, `UC-07.4`, `UC-09.3`, `UC-09.4`, `UC-10.1`, `UC-10.2`, `UC-10.3` |
| **`MISMATCH`** | **0** | — |
| **`MISSING`** | **10** | `UC-06.3`, `UC-07.5`, `UC-07.6`, `UC-07.7`, `UC-08.1`, `UC-08.2`, `UC-08.3`, `UC-09.1`, `UC-09.2`, `UC-10.4` |
| **`N/A`** | **0** | — |
| **Total** | **46** | All 46 Use Cases (`UC-01.1` – `UC-10.4`) |

---

## UC-01: Quản lý tài khoản cá nhân

- **Branch Verified**: `001-uc01-account-management`
- **Verification Evidence**: `npm run build` (`nest build`) exited `0`; `npx eslint` on UC-01 `src/` files exited `0`; `npm test -- --runInBand` (`7/7` suites, `36/36` tests passed); `npm run test:e2e -- --runInBand` (`test/uc01-account.e2e-spec.ts`: `1/1` suite, `6/6` E2E specs passed); **Live Full-Stack E2E** (`LIVE_E2E=1` against live NestJS `8089` + MySQL `datn:3306` + Gmail SMTP): `test/uc01-live-db.e2e-spec.ts` `1/1` passed (`UC-01.1`–`UC-01.7`) plus live client runs from `fe-datn`, `cms-datn`, and `mobile-app`.

### `UC-01.1`: Đăng nhập
- **Status**: `[PASS]`
- **Main Flow**:
  - `POST /auth/sign-in` (`SignInRequestDto`, `AuthController.signIn` `@HttpCode(200)`, `AuthService.signIn`) defaults omitted `audience` to `'client'`, validates `isEmailVerified`, distinguishes `UserStatus.BLOCKED` vs inactive (`UnauthorizedException`), blocks `ADMIN` on `'client'` (`403`) and `USER` on `'cms'` (`403`), issues `aud` on both `accessToken` and `refreshToken`, and always returns `refreshToken`.
  - `JwtStrategy.validate` and `RolesGuard.canActivate` (`@Audience`) block `'client'` Owner tokens on CMS routes (`/owner/*`, `/admin/*`, CMS review moderation routes).
- **Alt/Exception Flows**: `2a` (`401`), `3a` (unverified/blocked `401`, wrong platform `403`), `5a` (`POST /auth/refresh` preserves `aud` and verifies blacklist/status/email) — **PASS**.
- **Test Evidence**: `src/services/auth.service.spec.ts`, `src/common/jwt/jwt.strategy.spec.ts`, `src/common/guards/role.guard.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.1`).
- **Gap Ref**: Resolved (`BE-01`, `BE-02`, `BE-19`).

### `UC-01.2`: Đăng xuất
- **Status**: `[PASS]`
- **Main Flow**:
  - `@Public() @HttpCode(200) POST /auth/logout` (`AuthService.logout`) verifies JWT signatures (`ignoreExpiration: true`), extracts token from header/body/cookie, idempotently inserts `jti` into `tb_token_blacklist` (`orIgnore()`), and emits `session.revoked`.
  - `StreamAuthService` enforces signature, `tb_token_blacklist`, `ACTIVE`, `isEmailVerified`, and `aud` on both `/notifications/stream/:userId` and `/transactions/stream`, terminating open SSE streams on `session.revoked` without logging raw tokens.
- **Alt/Exception Flows**: `3a` (expired/repeated logout `200`), `4a` (blacklisted REST/refresh/SSE rejected `401` + payment SSE ownership `403`) — **PASS**.
- **Test Evidence**: `src/services/auth.service.spec.ts`, `src/common/jwt/stream-auth.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.2`).
- **Gap Ref**: Resolved (`BE-09` auth/SSE security & logging, `BE-19`).

### `UC-01.3`: Đổi mật khẩu
- **Status**: `[PASS]`
- **Main Flow**:
  - `@HttpCode(200) POST /users/me/change-password` (`ChangePasswordDto`, `UserController.changePassword`, `AuthService.changePassword`) validates `currentPassword` via `bcrypt.compare`, enforces password strength (`MinLength(6)` + `PASSWORD_REGEX`) and optional matching `confirmPassword`, and hashes `newPassword`.
- **Alt/Exception Flows**: `3a` (weak or mismatched `confirmPassword` `400`), `4a` (wrong current password `400`) — **PASS**.
- **Test Evidence**: `src/services/auth.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.3 & UC-01.4`).
- **Gap Ref**: Resolved.

### `UC-01.4`: Cập nhật hồ sơ cá nhân
- **Status**: `[PASS]`
- **Main Flow**:
  - `GET /users/me` and `PATCH /users/me` (`UpdateCurrentUserRequestDto`, `UserService.getCurrentUser`, `UserService.updateCurrentUser`) read and update `fullName`, `phoneNumber` (`PHONE_REGEX`), and `avatarUrl` (`@IsUrl({ require_tld: false })`), and reject empty update payloads (`400`).
- **Alt/Exception Flows**: `3a` (invalid phone/URL or empty body `400`), `3b` (missing/revoked JWT `401`) — **PASS**.
- **Test Evidence**: `src/services/user.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.3 & UC-01.4`).
- **Gap Ref**: Resolved (`BE-19`).

### `UC-01.5`: Quên mật khẩu
- **Status**: `[PASS]`
- **Main Flow**:
  - `POST /otp/send` (`purpose: RESET`), `POST /otp/verify`, and `@HttpCode(200) POST /auth/reset-password` generate `crypto.randomInt(100000, 1000000)` 6-digit codes, require registered user existence (`404` before SMTP dispatch), verify & mark `TBOTP.isUsed = true`, validate `ResetPasswordDto` strength, and consume `resetToken` once.
- **Alt/Exception Flows**: `2a` (unregistered email `404`, no mail sent), `3a` (wrong/expired/reused OTP or resetToken) — **PASS**.
- **Test Evidence**: `src/services/OTP.service.spec.ts`, `src/services/auth.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.5`).
- **Gap Ref**: Resolved (`BE-24`).

### `UC-01.6`: Đăng ký tài khoản
- **Status**: `[PASS]`
- **Main Flow**:
  - `POST /auth/sign-up` creates `TBUserDefault` with `isEmailVerified: false` (or refreshes unverified pending account) and dispatches `OtpPurpose.REG` outside the DB transaction.
  - `@Public() @HttpCode(200) POST /auth/verify-email` validates `REG` OTP, marks `TBOTP.isUsed = true`, and activates `isEmailVerified = true`.
- **Alt/Exception Flows**: `2a` (verified duplicate email `409`), pre-OTP login blocked (`401`), `4a` (invalid/expired OTP rejected) — **PASS**.
- **Test Evidence**: `src/services/OTP.service.spec.ts`, `src/services/auth.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.6`).
- **Gap Ref**: Resolved (`BE-02`, `BE-24`).

### `UC-01.7`: Đăng ký làm Chủ cơ sở (Gửi hồ sơ chờ duyệt)
- **Status**: `[PASS]`
- **Main Flow**:
  - Supports both authenticated Customer upgrade (`POST /users/me/owner-request`, **no OTP required** as of `2026-12-21`) and unauthenticated direct sign-up (`POST /auth/owner-register`, mandatory `OWN` Email OTP verification via `otp` or `verificationToken`), required `businessName` + `businessAddress`, optional `identityDocUrl` + `description`, `TBOwnerApplication` (`tb_owner_application`, `PENDING`), `ownerRequestStatus = PENDING`, and async `owner-application.submitted` Admin notifications.
- **Alt/Exception Flows**: `1a` (duplicate `PENDING`/`APPROVED` `409`, `ADMIN` rejected), `3a` (missing required fields `400`; missing/invalid `OWN` OTP rejected on `POST /auth/owner-register`) — **PASS**.
- **Cross-Repo Contract Note (`2026-12-21`)**: Decision finalized — removed mandatory `otp`/`verificationToken` from `POST /users/me/owner-request` (`src/dtos/user/ownerRequest.dto.ts`, `src/services/user.service.ts`) to match `fe-datn` (`5c02d65`). `POST /auth/owner-register` keeps mandatory `OWN` OTP.
- **Test Evidence**: `src/services/user.service.spec.ts`, `src/services/auth.service.spec.ts`, `src/services/OTP.service.spec.ts`, `test/uc01-account.e2e-spec.ts` (`UC-01.7`).
- **Gap Ref**: Resolved (`BE-10` UC-01.7 scope, `BE-24`).

---

## UC-02: Quản lý thông báo

### `UC-02.1`: Xem danh sách thông báo cá nhân
- **Status**: `[PASS]`
- `GET /notifications/me` giữ phản hồi mảng cho client cũ và trả `{ items, unreadCount }` khi yêu cầu `includeUnreadCount=true`. Lịch sử có `type` và được giới hạn theo tài khoản.

### `UC-02.2`: Đánh dấu thông báo đã đọc
- **Status**: `[PASS]`
- `PATCH /notifications/:id/read` kiểm tra quyền sở hữu, trả 403 hoặc 404 khi phù hợp và an toàn khi gọi lại.

### `UC-02.3`: Nhận thông báo thời gian thực (SSE Web Stream)
- **Status**: `[PASS]`
- `GET /notifications/stream/:userId` kiểm tra JWT, vai trò, audience và blacklist. Stream đóng khi phiên bị thu hồi hoặc hết hạn. Client gọi lại GET để bù thông báo bị lỡ.

### `UC-02.4`: Đăng ký thiết bị nhận thông báo (FCM Device Token)
- **Status**: `[PASS]` backend
- `POST /notifications/device-token` duy trì contract cũ và hỗ trợ đăng ký FCM cho Android/iOS. Gửi qua adapter được kiểm thử mô phỏng, gồm vô hiệu hóa an toàn token lỗi. Xác nhận nhận push trên thiết bị thật thuộc đợt mobile.

---

## UC-03: Tìm kiếm và lưu địa điểm yêu thích

- **Branch Verified**: `003-uc03-location-discovery`
- **Contract**: [uc03-location-discovery.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/contracts/uc03-location-discovery.md)
- **Verification Evidence**: `npx eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0`, `npm run build` (`nest build`), `npm test -- --runInBand` (`15/15` suites, `77/77` tests), `npm run test:e2e -- --runInBand` (`test/uc03-location-discovery.e2e-spec.ts` + UC-01/UC-02 mocked E2E), **Live MySQL + Migrations E2E** (`LIVE_E2E=1` `test/uc03-live-db.e2e-spec.ts`: runs all TypeORM migrations including `1797552000000-uc03-location-is-locked.ts` on isolated temp MySQL schema + Supertest HTTP across `UC-03.1`–`UC-03.5` + drops temp schema), Independent Spec Reviewer `APPROVED`.

### `UC-03.1`: Tìm kiếm và lọc địa điểm (Từ khóa, bản đồ, giá, loại hình)
- **Status**: `[PASS]`
- **Main Flow**: `GET /locations` (`LocationService.getLocations`, `LocationRepository.baseQueryBuilder`) enforces `isActive = true AND isLocked = false` on public searches, matches `keyword` accent-insensitively on BOTH `location.name` (with `đ`->`d` folding) and `address.normalFullAddress`, filters `ALL` deduplicated active `serviceIds`, validates `minPrice`/`maxPrice`, `minArea`/`maxArea`, and paired `lat`/`lng` + `radiusKm` (`10` km default), ignores `startDate`/`endDate` (`Q-01`), and exposes `isActive`/`isLocked` on `LocationDto`.
- **Alt/Exception Flows**: `2a` (empty results -> `200 { data: [], meta: { total: 0 } }`), invalid ranges/geo coords (`400`) — **PASS**.
- **Test Evidence**: `src/repositories/location.repository.spec.ts`, `src/services/location.service.spec.ts`, `test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`.
- **Gap Ref**: Resolved (`BE-05`, `BE-14` visibility).

### `UC-03.2`: Xem chi tiết địa điểm
- **Status**: `[PASS]`
- **Main Flow**: `GET /locations/:id` and `GET /locations/:id/related` enforce `isActive = true AND isLocked = false`, return full details (`quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`, `isActive`, `isLocked`, `owner { id, fullName, phoneNumber, avatarUrl }`, `address`, `type`, `media`, `services`), and return up to `3` active unlocked related locations (`meta.limit = 3`).
- **Alt/Exception Flows**: `2a` (missing, `isActive = false`, or `isLocked = true` -> `404 NotFoundException`) — **PASS**.
- **Test Evidence**: `src/repositories/location.repository.spec.ts`, `src/services/location.service.spec.ts`, `test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`.
- **Gap Ref**: Resolved (`BE-05`, `NEW`).

### `UC-03.3`: Kiểm tra lịch phòng trống (Theo giờ / Theo đêm)
- **Status**: `[PASS]`
- **Main Flow**: `GET /booking/available-rooms` (`BookingService.getAvailableRooms`, `BookingRepository.findLocationForAvailability` + `getAvailableRooms`) enforces `isActive && !isLocked`, supports `HOURLY` and `NIGHTLY` Sweep-Line concurrency, validates mode pricing and `minHours`, accepts optional `roomCount` (default `1`), and returns `{ availableRooms, bookingType, unitPrice, durationUnits, roomCount, estimatedTotal, depositAmount }` (`15%` rounded VND).
- **Alt/Exception Flows**: `2a` (past `startTime`/`startDate`, `end <= start`, `< minHours`, unsupported mode -> `400`; inactive/locked/missing -> `404`), `3a` (0 rooms -> `200 { availableRooms: 0, ... }`) — **PASS**.
- **Test Evidence**: `src/services/booking.service.spec.ts`, `test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`.
- **Gap Ref**: Resolved (`NEW`).

### `UC-03.4`: Lưu / bỏ lưu địa điểm yêu thích
- **Status**: `[PASS]`
- **Main Flow**: `POST /locations/:id/toggle-favourite` (`LocationService.toggleFavouriteLocation`) allows authenticated users to remove an already-saved favourite even if the location later became inactive/locked (`Q-02`), while requiring `isActive = true AND isLocked = false` to add a new favourite.
- **Alt/Exception Flows**: `1a` (`401`), `2a` (`NotFoundException` `404` when adding missing/inactive/locked) — **PASS**.
- **Test Evidence**: `src/services/location.service.spec.ts`, `test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`.
- **Gap Ref**: Resolved (`NONE`).

### `UC-03.5`: Xem danh sách địa điểm yêu thích
- **Status**: `[PASS]`
- **Main Flow**: `GET /locations?isFavourite=true` requires authentication (`401 Unauthorized` when unauthenticated) and returns paginated saved favourites including previously saved inactive/locked locations with explicit `isActive` and `isLocked` status flags (`Q-02`).
- **Alt/Exception Flows**: `1a` (unauthenticated `401`), `2a` (empty `200 []`) — **PASS**.
- **Test Evidence**: `src/repositories/location.repository.spec.ts`, `src/services/location.service.spec.ts`, `test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`.
- **Gap Ref**: Resolved (`BE-05`, `NEW`).

---

## UC-04: Đặt phòng

### `UC-04.1`: Tạo đơn đặt phòng

- **Status**: `[PASS]`
- Backend định giá thuê theo giờ hoặc đêm, lưu ghi chú và giữ chỗ 10 phút. Kiểm tra địa điểm đang hoạt động, không bị khóa, khác chủ sở hữu và thời gian hợp lệ.
- Cache TTL hỗ trợ kiểm tra nhanh. MySQL khóa cơ sở và các ngày liên quan trước khi tính sức chứa. Scheduler thu hồi đơn hết hạn theo từng giao dịch với `SKIP LOCKED` và phát thông báo cho khách hàng, chủ cơ sở.

### `UC-04.2`: Thanh toán cọc trực tuyến (Quét VietQR PayOS)

- **Status**: `[PASS]`
- Checkout kiểm tra hạn trước khi gọi PayOS, giữ giá cọc đã chốt và tái sử dụng một giao dịch khi khách thử lại. Phản hồi gồm VietQR, `paymentId`, tiền cọc và hạn giữ chỗ.
- Webhook xác thực chữ ký, ghi `paidAt`, xác nhận đơn và phát sự kiện sau commit. Live E2E kiểm chứng 20/20 callback trùng lặp trả HTTP 200 với đúng một lần xác nhận. Tiền đến sau khi đơn đóng được ghi để đối soát.
- SSE xác thực phiên và quyền sở hữu. Vé QR chuyển sang UC-05 theo Q-01.

### `UC-04.3`: Hủy đặt phòng

- **Status**: `[PASS]`
- Kiểm tra chủ đơn và trạng thái cho phép hủy. Backend trả phòng trong giao dịch DB, phát thông báo và thử đóng lại link PayOS khi gateway tạm thời thất bại.

### `UC-04.4`: Tạo yêu cầu hoàn tiền theo chính sách hủy

- **Status**: `[PASS]`
- Tính 100% / 50% / 0% trên tiền cọc đã trả, theo giờ nhận phòng thực tế hoặc 14:00 GMT+7 cho thuê đêm. Bậc 0% giữ `PAID`, không yêu cầu thông tin ngân hàng, không tạo hồ sơ hoàn tiền.

### `UC-04.5`: Xem lịch sử đặt phòng

- **Status**: `[PASS]`
- `GET /booking/me` lọc cả trạng thái 0 và 1, trả bộ đếm toàn bộ đơn của khách hàng và kèm hạn giữ chỗ, thông tin thanh toán và hoàn tiền gần nhất.

Bằng chứng kiểm chứng và mốc tiếp theo nằm trong [bàn giao UC-04](task.md#kiểm-chứng-uc-04--2026-12-18).

---

## UC-05: Xác thực nhận và trả phòng (Check-in / Check-out)

- **Branch Verified**: `005-uc05-qr-checkin-checkout`
- **Contract**: [uc05-qr-checkin-checkout.md](file:///d:/DATN/CODE/be-datn/specs/005-uc05-qr-checkin-checkout/contracts/uc05-qr-checkin-checkout.md)
- **Verification Evidence**: `npm run build` (`0`), `npx eslint` on changed files `--max-warnings=0` (`0`), `npm test -- --runInBand` (`20/20` suites, `100/100` tests), `npm run test:e2e -- --runInBand` (`4/4` mocked suites, `25/25` tests), `LIVE_E2E=1` `test/uc05-live-db.e2e-spec.ts` (`1/1` passed, migration up/down/re-up on disposable MySQL 3306 schema, RBAC, tamper rejection, duplicate guards), Independent Spec Reviewer `APPROVED` (`0` blockers).

### `UC-05.1`: Xem / xuất trình vé điện tử QR
- **Status**: `[PASS]`
- **Main Flow**: `TBBooking.qrTicketToken` (`varchar(512)`), `STH1.*` HMAC-SHA256 + `timingSafeEqual` (`src/utils/qr-ticket.util.ts`), signed on webhook `CONFIRMED` (`bookingProcess.service.ts`) and lazily on `GET /booking/:bookingCode/ticket` (`@Audience('client')`).
- **Alt/Exception Flows**: non-owner `404`, non-`[CONFIRMED, CHECKED_IN]` status `400` — **PASS**.
- **Test Evidence**: `src/utils/qr-ticket.util.spec.ts`, `src/services/bookingProcess.service.spec.ts`, `test/uc05-live-db.e2e-spec.ts`.

### `UC-05.2`: Quét mã QR nhận phòng (Check-in Scanner)
- **Status**: `[PASS]`
- **Main Flow**: `BookingStatus.CHECKED_IN = 5`, `TBBooking.checkedInAt`, `POST /booking/check-in` (`@HttpCode(200) @Role(UserRole.OWNER) @Audience('cms')`) with `pessimistic_write` row lock inside transaction.
- **Alt/Exception Flows**: non-owner `403`, invalid/tampered/mismatched QR `400`, wrong status `400`, duplicate check-in `409` — **PASS**.
- **Test Evidence**: `test/uc05-live-db.e2e-spec.ts`.

### `UC-05.3`: Xác nhận trả phòng (Check-out hoàn tất đơn)
- **Status**: `[PASS]`
- **Main Flow**: `TBBooking.checkedOutAt`, `POST /booking/complete` (`@HttpCode(200) @Role(UserRole.OWNER) @Audience('cms')`) transitioning `CHECKED_IN -> COMPLETED` with `pessimistic_write` lock.
- **Alt/Exception Flows**: non-owner `403`, wrong status `400`, duplicate complete `409` — **PASS**.
- **Test Evidence**: `test/uc05-live-db.e2e-spec.ts`.

---

## UC-06: Đánh giá và phản hồi

### `UC-06.1`: Viết đánh giá & chấm điểm sao
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `POST /location-reviews` verifies booking ownership, `COMPLETED`, `UQ_location_review_booking`, saves review, recalculates `averageRating`.
  - **Fails**: Does not notify Owner; lacks explicit `location.ownerId !== userId` check; unreachable while `UC-05.3` is missing.
- **Alt/Exception Flows**: `2a`: **PARTIAL** (`comment` is `@IsOptional()`); `3a`: **PASS**.
- **Gap Ref**: `BE-17`, `BE-03`, `BE-18`

### `UC-06.2`: Xem danh sách đánh giá
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `GET /location-reviews/location/:locationId` returns paginated visible reviews with `ownerReply` & `averageRating`.
  - **Fails**: Missing star rating filter and star distribution breakdown.
- **Alt/Exception Flows**: `3a`: **PASS**.
- **Gap Ref**: `BE-17`

### `UC-06.3`: Báo cáo đánh giá vi phạm
- **Status**: `[MISSING]`
- **Main Flow**: Missing `tb_review_report` entity, `POST /location-reviews/:id/report`, and Admin notification.
- **Alt/Exception Flows**: `1a`, `3a`: **FAIL**.
- **Gap Ref**: `BE-17`, `BE-20`

### `UC-06.4`: Phản hồi đánh giá
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `PATCH /location-reviews/:id/reply` verifies `location.ownerId === ownerId`, enforces `@Audience('cms')` (`src/controllers/location-review.controller.ts:56`), saves `ownerReply`, and stages Customer notification `NotificationType.REVIEW_REPLIED` (`src/services/location-review.service.ts:107-117`).
  - **Fails**: Missing `repliedAt` column.
- **Alt/Exception Flows**: `2a`, `3a`: **PASS**.
- **Gap Ref**: `BE-17`, `BE-18`, `BE-20`, `BE-01`

---

## UC-07: Quản lý địa điểm, biểu giá và lịch biểu

### `UC-07.1`: Thêm mới địa điểm / phòng
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `POST /owner/location` (`@Role(UserRole.OWNER)` + `@Audience('cms')` at `src/controllers/owner/location.controller.ts:28-29`) persists `TBLocation`, `TBLocationAddress`, `TBLocationMedia`, `TBLocationService`.
  - **Fails**: `CreateLocationRequestDto` omits `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`; skips `locationTypeExists` / `serviceIds` validation.
- **Alt/Exception Flows**: `2a`, `5a`: **PASS**.
- **Gap Ref**: `BE-11`, `BE-01`, `NEW`

### `UC-07.2`: Cấu hình biểu giá (Theo giờ & Theo đêm)
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `TBLocation` & `UpdateLocationRequestDto` hold flat `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`.
  - **Fails**: Omitted from `CreateLocationRequestDto`; `tb_location_pricing` (`HOUR`/`NIGHT`/`PKG`) & CRUD endpoints do not exist.
- **Alt/Exception Flows**: `3a`: **FAIL** (`UpdateLocationRequestDto` uses `@Min(0)` permitting `0`).
- **Gap Ref**: `BE-11`, `BE-20`, `NEW`

### `UC-07.3`: Cập nhật thông tin & tiện ích
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `PATCH /owner/location/:id` (`@Role(UserRole.OWNER)` + `@Audience('cms')` at `src/controllers/owner/location.controller.ts:28-29`) verifies ownership and updates basic info & `quantity`.
  - **Fails**: `UpdateLocationRequestDto` omits `maxGuestCount`, `locationTypeId`, `address`, `services`, `media`.
- **Alt/Exception Flows**: `4a`: **PASS**; `4b` (reduce `quantity` below active bookings): **FAIL**.
- **Gap Ref**: `BE-11`, `BE-01`

### `UC-07.4`: Tải lên và quản lý hình ảnh
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `POST /upload/signature`, `/upload/image`, `/upload/video` (`CloudinaryController`).
  - **Fails**: Lacks `@Role(...)` guard; no location media update/reorder/delete endpoint (`deleteMedia` unused).
- **Alt/Exception Flows**: `2a`, `3a`: **PASS**.
- **Gap Ref**: `BE-11`, `BE-24`

### `UC-07.5`: Bật / tắt trạng thái hoạt động
- **Status**: `[MISSING]`
- **Main Flow**: `TBLocation.isLocked` (`src/entities/location/location.entity.ts:93-94`) and public `isActive = true AND isLocked = false` enforcement ARE implemented (UC-03), **but** Owner `isActive` toggle (`UpdateLocationRequestDto.isActive`) and Admin-lock re-enable guard remain missing. *(Note: CMS currently calls `PATCH /owner/location/:id/status` vs `PATCH /owner/location/:id`.)*
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-11`, `BE-14`, `BE-05`

### `UC-07.6`: Theo dõi lịch biểu phòng (Calendar / Timeline)
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /owner/calendar` and booking/hold/cancel/expire SSE events.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-11`, `BE-18`

### `UC-07.7`: Quản lý danh sách đơn đặt phòng
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /owner/bookings` and owner booking detail endpoint.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-11`

---

## UC-08: Thống kê và báo cáo doanh thu

### `UC-08.1`: Xem thống kê doanh thu & tỷ lệ lấp đầy cơ sở
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /owner/reports/revenue` and `GET /owner/dashboard`.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-12`

### `UC-08.2`: Xem bảng điều khiển thống kê toàn hệ thống (Admin Dashboard)
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /admin/reports/overview` and `GET /admin/dashboard`.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-12`

### `UC-08.3`: Xuất báo cáo doanh thu & đối soát (Excel / CSV)
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /*/reports/export` and Excel/CSV export dependency.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-12`

---

## UC-09: Quản trị người dùng và phân quyền

### `UC-09.1`: Tra cứu và lọc danh sách người dùng
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /admin/users`.
- **Alt/Exception Flows**: `3a`: **FAIL**.
- **Gap Ref**: `BE-13`

### `UC-09.2`: Khóa / mở khóa tài khoản người dùng
- **Status**: `[MISSING]`
- **Main Flow**: Missing `PATCH /admin/users/:id/status`, session revocation, and lock notification.
- **Alt/Exception Flows**: `3a` (self-lock guard): **FAIL**.
- **Gap Ref**: `BE-13`

### `UC-09.3`: Xem danh sách hồ sơ đăng ký Chủ cơ sở
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `GET /admin/owners` (`@Role(UserRole.ADMIN)` + `@Audience('cms')` at `src/controllers/admin/owner.controller.ts:25-26`) returns paginated owner applications by status & keyword.
  - **Fails**: Reads `tb_user_default` instead of joining `tb_owner_application` (missing `businessName`, `businessAddress`, `identityDocUrl`, `description`, `rejectReason`, `reviewedBy`, `reviewedAt`).
- **Alt/Exception Flows**: `3a`: **PASS**.
- **Gap Ref**: `BE-10`, `BE-20`, `BE-01`

### `UC-09.4`: Phê duyệt / từ chối hồ sơ đăng ký Chủ cơ sở
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `PATCH /admin/owners/:userId/status` (`@Role(UserRole.ADMIN)` + `@Audience('cms')` at `src/controllers/admin/owner.controller.ts:26`) rejects non-`PENDING` updates with `409 Conflict` (except idempotent same-status retry), resolves `TBOwnerApplication` `reviewedBy`/`reviewedAt` (`src/repositories/owner-application.repository.ts:43-53`), updates status/role, and stages `OWNER_APPLICATION_DECIDED` (in-app + SSE + FCM push via `NotificationPushService`, `src/services/admin/owner.service.ts:59-104`).
  - **Fails**: Missing `rejectReason` validation/persistence and SMTP decision email.
- **Alt/Exception Flows**: `2a` (missing `rejectReason`): **FAIL**; `3a` (non-`PENDING` overwrite): **PASS** (`409 Conflict`).
- **Gap Ref**: `BE-10`, `BE-18`, `BE-01`

---

## UC-10: Kiểm duyệt hệ thống và xử lý hoàn tiền

### `UC-10.1`: Khóa / mở khóa địa điểm vi phạm
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `GET /admin/locations` lists all locations including `isLocked` (`src/repositories/location.repository.ts:910,963`); `TBLocation.isLocked` (`src/entities/location/location.entity.ts:93-94`) and public/booking lock enforcement (`src/services/booking.service.ts:140`, `location.repository.ts`) ARE implemented.
  - **Fails**: Missing `PATCH /admin/locations/:id/status` (`isLocked`, `lockReason`, Owner notification).
- **Alt/Exception Flows**: `4a`: **FAIL**.
- **Gap Ref**: `BE-14`, `BE-05`, `BE-04`

### `UC-10.2`: Quản lý danh mục loại hình & tiện ích dịch vụ
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `GET /services`, `POST /services`.
  - **Fails**: `POST /services` lacks `@Role(UserRole.ADMIN)`; missing `PATCH /services/:id`, `icon`/`isActive`/`createdAt`, and all `TBLocationType` Admin CRUD (`isActive`, `UK(code)`).
- **Alt/Exception Flows**: `2a`: **FAIL**; `3a`: **PARTIAL** (returns existing service silently instead of conflict error).
- **Gap Ref**: `BE-16`, `BE-01`

### `UC-10.3`: Ẩn / hiện đánh giá vi phạm
- **Status**: `[PARTIAL]`
- **Main Flow**:
  - **Works**: `PATCH /location-reviews/:id/visibility` (`@Audience('cms')` at `src/controllers/location-review.controller.ts:72`) toggles `isHidden` and recalculates `averageRating`.
  - **Fails**: Missing `tb_review_report` queue & resolution endpoints.
- **Alt/Exception Flows**: `3a`: **PASS** (`NotFoundException`).
- **Gap Ref**: `BE-17`, `BE-20`, `BE-01`

### `UC-10.4`: Đối soát và xác nhận hoàn tiền (Refund Processing)
- **Status**: `[MISSING]`
- **Main Flow**: Missing `GET /admin/refunds`, `PATCH /admin/refunds/:id`, `TBPayment` `REFUNDED` sync, audit fields (`processedBy`, `processedAt`), and Customer notifications.
- **Alt/Exception Flows**: `2a`: **FAIL**.
- **Gap Ref**: `BE-15`, `BE-20`

## Kiểm chứng UC-02 · 2026-12-18

- MySQL 8.0.46 trên schema tạm xác minh migration lên/xuống, phục hồi sau gián đoạn, đổi tài khoản trên thiết bị, rollback/replay lịch sử và tranh chấp giữa worker hết hạn với callback PayOS.
- Live full-stack trên NestJS và MySQL local xác minh UC-02.1–02.4 qua kết nối HTTP/SSE thật. Hai sự kiện nộp và duyệt hồ sơ chạy qua API nghiệp vụ. Ba tài khoản e2e- và các bản ghi thử nghiệm được dọn cùng schema riêng.
- E2E xác minh phục hồi thông báo từ danh sách, thu hồi SSE theo phiên, hết hạn JWT và OpenAPI. Adapter FCM được kiểm thử mô phỏng.
- Kết quả build, lint, unit, E2E và mẫu đo local được ghi trong [bàn giao UC-02](task.md#kiểm-chứng-uc-02--2026-12-18).
