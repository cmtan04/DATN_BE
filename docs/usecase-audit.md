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
| **`PASS`** | **47** | `UC-01.1`–`UC-10.4` (**100% Backend Complete!**), `UC-09.5` (chưa có trong SRS) |
| **`PARTIAL`** | **0** | — |
| **`MISMATCH`** | **0** | — |
| **`MISSING`** | **0** | — |
| **`N/A`** | **0** | — |
| **Total** | **47** | 46 Use Case của SRS và `UC-09.5` |

Bản vá bảo mật và thanh toán ngày 2026-12-22 cho UC-01, UC-04 và UC-10: xem [bàn giao](task.md#vá-bảo-mật-và-thanh-toán--2026-12-22).

Hoàn cọc và chi phí hủy tự động sau khi Quản trị viên duyệt (UC-10.4, UC-04): xem [bàn giao](task.md#chuyển-tiền-tự-động-sau-khi-duyệt--2026-12-22).

Quản trị viên hủy đơn, khách không đến và tự hoàn tất (UC-04, UC-05, UC-10): xem [bàn giao](task.md#đóng-đơn-đúng-cách--2026-12-22).

Khớp SRS và chi trả phí hủy ngày 2026-12-22 cho UC-04.3, 05.2, 05.3, 07.3, 08 và 10.4: xem [bàn giao](task.md#khớp-srs-và-chi-trả-phí-hủy--2026-12-22).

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
- **Cập nhật 2026-12-24** (`019-notification-audience`): thông báo quản lý cơ sở và của Quản trị viên chỉ có trên CMS; app và web chỉ có thông báo của người đặt. Áp dụng cho danh sách, số chưa đọc, đánh dấu đã đọc, SSE và push.
- **Status**: `[PASS]`
- `GET /notifications/me` trả 100 thông báo mỗi trang (`page`), giữ phản hồi mảng cho client cũ và trả `{ items, unreadCount }` khi yêu cầu `includeUnreadCount=true`. Lịch sử có `type` và được giới hạn theo tài khoản.

### `UC-02.2`: Đánh dấu thông báo đã đọc
- **Status**: `[PASS]`
- `PATCH /notifications/:id/read` kiểm tra quyền sở hữu, trả 403 hoặc 404 khi phù hợp và an toàn khi gọi lại.
- `PATCH /notifications/read-all` (`020-mark-all-read`) đánh dấu mọi thông báo chưa đọc của phía đang đăng nhập và thông báo chung, trả `{ updated }`, an toàn khi gọi lại.

### `UC-02.3`: Nhận thông báo thời gian thực (SSE Web Stream)
- **Status**: `[PASS]`
- `GET /notifications/stream/:userId` kiểm tra JWT, vai trò, audience và blacklist. Stream đóng khi phiên bị thu hồi hoặc hết hạn. Client gọi lại GET để bù thông báo bị lỡ.

### `UC-02.4`: Đăng ký thiết bị nhận thông báo (FCM Device Token)
- **Cập nhật 2026-12-23** (`016-push-content-target`): thông báo đẩy có nội dung thật và mang `bookingCode` hoặc `locationId` để ứng dụng mở đúng màn.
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
- **Main Flow**: `GET /locations/:id` and `GET /locations/:id/related` enforce `isActive = true AND isLocked = false`, return full details (`quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`, `isActive`, `isLocked`, `owner { id, fullName, avatarUrl }`, `address`, `type`, `media`, `services`), and return up to `3` active unlocked related locations (`meta.limit = 3`).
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
- Webhook xác thực chữ ký, ghi `paidAt`, xác nhận đơn và phát sự kiện sau commit. Live E2E kiểm chứng 20/20 callback trùng lặp trả HTTP 200 với đúng một lần xác nhận. Tiền đến sau khi đơn đóng sinh yêu cầu hoàn 100%; mất webhook thì hệ thống tự hỏi payOS trước khi hủy đơn.
- SSE xác thực phiên và quyền sở hữu. Vé QR chuyển sang UC-05 theo Q-01.

### `UC-04.3`: Hủy đặt phòng

- **Status**: `[PASS]`
- Kiểm tra chủ đơn và trạng thái cho phép hủy. Backend trả phòng trong giao dịch DB, phát thông báo và thử đóng lại link PayOS khi gateway tạm thời thất bại.
- Hủy muộn: nửa phí hủy thành khoản phải trả cho Chủ cơ sở (`tb_owner_payout`) trong cùng giao dịch. SRS chưa có luồng này.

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
- **Alt/Exception Flows**: non-owner `403`, invalid/tampered/mismatched QR `400`, outside the window (00:00 Vietnam time of the arrival day until the rental ends) `400`, already processed `409` with `processedAt` — **PASS**. The guest gets one in-app and push notification.
- **Test Evidence**: `test/uc05-live-db.e2e-spec.ts`.

### `UC-05.3`: Xác nhận trả phòng (Check-out hoàn tất đơn)
- **Status**: `[PASS]`
- **Main Flow**: `TBBooking.checkedOutAt`, `POST /booking/complete` (`@HttpCode(200) @Role(UserRole.OWNER) @Audience('cms')`) transitioning `CHECKED_IN -> COMPLETED` with `pessimistic_write` lock.
- **Alt/Exception Flows**: non-owner `403`, wrong status `400`, duplicate complete `409` — **PASS**. The guest gets one completion notice with a review invitation.
- **Test Evidence**: `test/uc05-live-db.e2e-spec.ts`.

---

## UC-06: Đánh giá và phản hồi

- **Branch Verified**: `006-uc06-reviews-and-reports`
- **Contract**: [uc06-reviews-and-reports.md](file:///d:/DATN/CODE/be-datn/specs/006-uc06-reviews-and-reports/contracts/uc06-reviews-and-reports.md)
- **Verification Evidence**: `npm run build` (`0`), `npx eslint` on changed files `--max-warnings=0` (`0`), `npm test -- --runInBand` (`20/20` suites, `105/105` tests), `npm run test:e2e -- --runInBand` (`4/4` mocked suites, `25/25` tests), `LIVE_E2E=1` `test/uc06-live-db.e2e-spec.ts` (`1/1`, `118 ms`).

### `UC-06.1`: Viết đánh giá & chấm điểm sao
- **Status**: `[PASS]`
- **Main Flow**: `POST /location-reviews` verifies booking owner, `COMPLETED`, anti-self-review (`403`), unique booking review (`409`), recalculates `averageRating`, and stages `REVIEW_CREATED` notification to `location.ownerId`.

### `UC-06.2`: Xem danh sách đánh giá
- **Status**: `[PASS]`
- **Main Flow**: `GET /location-reviews/location/:locationId` supports optional `rating` (`1`–`5`) and `hasReply` (`true`/`false`) filters, returns `repliedAt` and full-location `ratingBreakdown` (`1`–`5`).

### `UC-06.3`: Báo cáo đánh giá vi phạm
- **Status**: `[PASS]`
- **Main Flow**: `TBReviewReport` (`tb_review_report`) + `POST /location-reviews/:id/report` (`404` missing, `409` duplicate, `PENDING`, stages `REVIEW_REPORTED` notification to active `ADMIN` users).

### `UC-06.4`: Phản hồi đánh giá
- **Status**: `[PASS]`
- **Main Flow**: `PATCH /location-reviews/:id/reply` (`@Role(UserRole.OWNER) @Audience('cms')`) persists `ownerReply` + `repliedAt` and stages `REVIEW_REPLIED` on first reply.

---

## UC-07: Quản lý địa điểm, biểu giá và lịch biểu

- **Branch Verified**: `007-uc07-owner-management`
- **Contract**: [uc07-owner-management.md](file:///d:/DATN/CODE/be-datn/specs/007-uc07-owner-management/contracts/uc07-owner-management.md)
- **Verification Evidence**: `npm run build` (`0`), `eslint --max-warnings=0` (`0`), `npm test -- --runInBand` (`21/21` suites, `108/108` tests), `npm run test:e2e -- --runInBand` (`4/4` mocked suites, `25/25` tests), `LIVE_E2E=1` `test/uc07-live-db.e2e-spec.ts` (`1/1`, `113 ms`).

### `UC-07.1`–`UC-07.5`: Quản lý địa điểm, biểu giá, tiện ích, media & trạng thái
- **Status**: `[PASS]`
- **Main Flow**: `POST /owner/location` validates `locationTypeId` & `services[].serviceId` and persists `hourlyPrice`/`nightlyPrice`/`minHours`/`bufferMinutes`. `PATCH /owner/location/:id` enforces `@Min(1)` on prices, blocks `isActive: true` when `isLocked` (`403`), blocks reducing `quantity` below active room demand (`409`), and supports `maxGuestCount`, `locationTypeId`, `isActive`, `services`, `media`.
- **Closed locations (`2026-12-23`)**: `GET /owner/location/:id` returns a hidden or locked location with its lock reason and everything needed to save it back. `POST /owner/location/:id/unlock-requests` asks the admin to unlock; one request may wait. `media` needs an image and takes one video at most; the cover is never a video. Contract: [018](../specs/018-location-unlock-request/contracts/location-unlock-api.md).

### `UC-07.6`: Theo dõi lịch biểu phòng (Calendar / Timeline)
- **Status**: `[PASS]`
- **Main Flow**: `GET /owner/calendar` (`@Role(UserRole.OWNER) @Audience('cms')`) returns owner locations and non-`CANCELLED` overlapping bookings for `[fromDate, toDate]`.

### `UC-07.7`: Quản lý danh sách đơn đặt phòng
- **Status**: `[PASS]`
- **Main Flow**: `GET /owner/bookings` (paginated, filtered, sorted by `sortBy=date|amount`, with `statusCounts`) and `GET /owner/bookings/:bookingCode` (`403` wrong owner, `404` missing) with guest, location, payment, and refund summaries.
- **Customers (`2026-12-23`)**: `GET /owner/customers` lists the guests of the owner with booking count, value of valid bookings and last booking; search by name, `status`, `sortBy=date|amount`.
- **Contacts (`2026-12-23`)**: guest email and phone, and the owner phone on the ticket, are `null` until 72 hours before check-in (`src/utils/contact-visibility.util.ts`). Public questions replace calling before booking: `/location-questions`, `/owner/questions`, `/admin/location-questions`.

---

## UC-08: Thống kê và báo cáo doanh thu

- **Branch Verified**: `008-uc08-reports-and-dashboard`
- **Contract**: [uc08-reports-and-dashboard.md](file:///d:/DATN/CODE/be-datn/specs/008-uc08-reports-and-dashboard/contracts/uc08-reports-and-dashboard.md)
- **Verification Evidence**: `npm run build` (`0`), `eslint --max-warnings=0` (`0`), `npm test -- --runInBand` (`22/22` suites, `109/109` tests), `LIVE_E2E=1` `test/uc08-live-db.e2e-spec.ts` (`1/1`, `51 ms`).

### `UC-08.1`: Xem thống kê doanh thu & tỷ lệ lấp đầy cơ sở
- **Status**: `[PASS]`
- **Main Flow**: `GET /owner/dashboard` and `GET /owner/reports/revenue` (`@Role(UserRole.OWNER) @Audience('cms')`). Revenue = total minus deposit at check-out, plus the owner's share of cancellation fees; occupancy by room-day; gapless `series`.

- **Chart data (`2026-12-23`)**: owner and admin dashboards and reports return `statusCounts` and `series` (revenue, bookings, occupancy); dashboards add `recentBookings`, reports add `recentCustomers`.

### `UC-08.2`: Xem bảng điều khiển thống kê toàn hệ thống (Admin Dashboard)
- **Status**: `[PASS]`
- **Main Flow**: Revenue = deposits received minus refunds sent minus owner shares. `GET /admin/dashboard` (with `pendingQueues`) and `GET /admin/reports/overview` (`@Role(UserRole.ADMIN) @Audience('cms')`).

- **Filters and new accounts (`2026-12-23`)**: the dashboard, report and CSV also filter by location type and province; the dashboard adds `newUsers` and `newOwners`; `GET /admin/reports/provinces` lists the choices. Spec: `specs/017-admin-report-filters`.

### `UC-08.3`: Xuất báo cáo doanh thu & đối soát (Excel / CSV)
- **Status**: `[PASS]`
- **Main Flow**: `GET /owner/reports/export?format=csv` and `GET /admin/reports/export?format=csv` returning UTF-8 BOM RFC-4180 CSV with formula-injection neutralization.

---

## UC-09: Quản trị người dùng và phân quyền

- **Branch Verified**: `009-uc09-admin-users-owners`
- **Contract**: [uc09-admin-users-owners.md](file:///d:/DATN/CODE/be-datn/specs/009-uc09-admin-users-owners/contracts/uc09-admin-users-owners.md)
- **Verification Evidence**: `npm run build` (`0`), `eslint --max-warnings=0` (`0`), `npm test -- --runInBand` (`23/23` suites, `112/112` tests), `LIVE_E2E=1` `test/uc09-live-db.e2e-spec.ts` (`1/1`, `85 ms`).

### `UC-09.1`–`UC-09.2`: Tra cứu & khóa / mở khóa tài khoản người dùng
- **Status**: `[PASS]`
- **Main Flow**: `GET /admin/users` (paginated, filterable by `role`/`status`/`search`), `PATCH /admin/users/:id/status` (self-lock guard `400`, `session.revoked` emit on `BLOCKED`, user notification).
- **Yêu cầu mở khóa tài khoản** (spec 023): khóa bắt buộc có lý do; người bị khóa thấy lý do khi đăng nhập đúng mật khẩu, gửi `POST /auth/unlock-requests`; Quản trị viên xử lý ở `GET /admin/account-unlock-requests`, `PATCH .../:id/reject`, mở khóa là chấp nhận; kết quả gửi thêm qua email. [Contract](../specs/023-account-unlock-request/contracts/account-unlock-api.md), test `test/uc23-account-unlock-live-db.e2e-spec.ts` (`22/22`).

### `UC-09.3`–`UC-09.4`: Danh sách & duyệt / từ chối hồ sơ Chủ cơ sở
- **Status**: `[PASS]`
- **Main Flow**: `GET /admin/owners` joins latest `tb_owner_application` (`businessName`, `businessAddress`, `identityDocUrl`, `description`, `rejectReason`, `reviewedBy`, `reviewedAt`). `PATCH /admin/owners/:userId/status` enforces `rejectReason` on rejection (`400`) and persists it.

### `UC-09.5`: Gỡ vai trò Chủ cơ sở (đề xuất bổ sung vào SRS)
- **Status**: `[PASS]` · nhánh `021-revoke-owner-role`
- **Contract**: [owner-revocation-api.md](../specs/021-revoke-owner-role/contracts/owner-revocation-api.md)
- **Main Flow**: `GET /admin/owners/:userId/revocation` xem trước việc còn dở dang; `POST /admin/owners/:userId/revoke` (`reason` bắt buộc) đưa tài khoản về Khách hàng, ẩn địa điểm, thu hồi phiên, báo cho người đó. Còn đơn chưa kết thúc hoặc khoản chi trả trả được thì `409` kèm `blockers`.
- **Verification Evidence**: `test/uc21-revoke-owner-live-db.e2e-spec.ts` (`27/27`); xem [bàn giao](task.md#gỡ-vai-trò-chủ-cơ-sở--2026-12-24).

---

## UC-10: Kiểm duyệt hệ thống và xử lý hoàn tiền

- **Branch Verified**: `010-uc10-admin-moderation-refunds`
- **Contract**: [uc10-admin-moderation-refunds.md](file:///d:/DATN/CODE/be-datn/specs/010-uc10-admin-moderation-refunds/contracts/uc10-admin-moderation-refunds.md)
- **Verification Evidence**: `npm run build` (`0`), `eslint --max-warnings=0` (`0`), `npm test -- --runInBand` (`23/23` suites, `112/112` tests), `LIVE_E2E=1` `test/uc10-live-db.e2e-spec.ts` (`1/1`, `117 ms`).

### `UC-10.1`–`UC-10.4`: Khóa địa điểm, danh mục, xử lý báo cáo đánh giá & hoàn tiền
- **Status**: `[PASS]`
- **Main Flow**: `PATCH /admin/locations/:id/status` (requires `lockReason` when locking, sets `isActive=false`, notifies owner), `POST/PATCH/DELETE /services` guarded ADMIN+CMS (duplicate name or amenity in use `409`) + `POST/PATCH/DELETE /admin/location-types`, both with `isActive`, `GET/PATCH /admin/review-reports` (optional `hideReview` recalculating `averageRating`), `GET/PATCH /admin/refunds` (`search`, `sortBy`, `sortOrder`; rejects non-`PENDING` `409`, syncs `TBPayment.status = REFUNDED` on `COMPLETED`, notifies customer).
- **Unlock requests (`2026-12-23`)**: the lock reason is stored; `GET /admin/locations/:id`, `GET /admin/location-unlock-requests`, `PATCH /admin/location-unlock-requests/:id/reject`. Unlocking a location accepts its waiting request.

## Kiểm chứng UC-02 · 2026-12-18

- MySQL 8.0.46 trên schema tạm xác minh migration lên/xuống, phục hồi sau gián đoạn, đổi tài khoản trên thiết bị, rollback/replay lịch sử và tranh chấp giữa worker hết hạn với callback PayOS.
- Live full-stack trên NestJS và MySQL local xác minh UC-02.1–02.4 qua kết nối HTTP/SSE thật. Hai sự kiện nộp và duyệt hồ sơ chạy qua API nghiệp vụ. Ba tài khoản e2e- và các bản ghi thử nghiệm được dọn cùng schema riêng.
- E2E xác minh phục hồi thông báo từ danh sách, thu hồi SSE theo phiên, hết hạn JWT và OpenAPI. Adapter FCM được kiểm thử mô phỏng.
- Kết quả build, lint, unit, E2E và mẫu đo local được ghi trong [bàn giao UC-02](task.md#kiểm-chứng-uc-02--2026-12-18).

## Danh mục lỗi chung · 2026-12-24

- Mọi UC: phản hồi lỗi có thêm `code` ổn định và câu tiếng Việt; trạng thái HTTP và các trường cũ không đổi. Hợp đồng: [error-response.md](../specs/022-error-catalog/contracts/error-response.md).
- Kết quả kiểm chứng ghi trong [bàn giao](task.md#danh-mục-lỗi-chung--2026-12-24).
