# Gap Analysis — Backend API (`be-datn`)

- **Repository**: `CODE/be-datn`
- **Analysis Date**: `2026-12-21` (Post-CMS/FE UI Finalization Review; branch `004-uc04-booking-payment` @ `eed72d0`)
- **Reference Specs**:
  - `Báo cáo/Tuần 4/Tuan_04_Phan_tich_yeu_cau_SRS.md` (SRS)
  - `Báo cáo/Tuần 5/Tuan_05_Thiet_ke_he_thong.md` (System Design)
- **Constitution**: `.specify/memory/constitution.md` (`v1.0.0`)

## Summary

| Priority | `[RESOLVED]` | `[MISSING]` | `[PARTIAL]` | `[MISMATCH]` | Total |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **P0** | 8 | 1 | 0 | 0 | **9** |
| **P1** | 1 | 4 | 5 | 1 | **11** |
| **P2** | 2 | 1 | 2 | 0 | **5** |
| **Total** | **11** | **6** | **7** | **1** | **25** |

*(Tracked IDs `BE-01`–`BE-24`: 24 unique IDs; `BE-18` backend resolved, `BE-01`/`02`/`04`/`05`/`06`/`07`/`08`/`09`/`19`/`22` resolved — see item entries below for exact scope.)*

## Verified Implemented Baseline

- **Auth & Blacklist Core (`UC-01.2`, `UC-01.3`, `UC-01.5`)**: `bcrypt` password hashing (`ROUNDS = 10`), `tb_token_blacklist` with `UNIQUE(jti)` checked in `JwtStrategy.validate()`, daily cleanup cron `@Cron('0 3 * * *')` in `AuthService.cleanupExpiredBlacklistTokens()`, `changePassword`, `resetPassword`, `OTPService` (6-digit `crypto.randomInt`, 5-minute TTL, SMTP via Nodemailer).
- **Notifications Core (`UC-02.1`–`UC-02.4`)**: `GET /notifications/me`, `PATCH /notifications/:id/read`, `SSE /notifications/stream/:userId` via `EventEmitter2`, and `POST /notifications/device-token` with `tb_user_device_token` (`UQ_USER_DEVICE_TOKEN_TOKEN`).
- **Public Location & Favourites (`UC-03.1`–`UC-03.5`)**: `GET /locations` (radius Haversine filter, price/area/guest/type filters, `isFavourite` join), `GET /locations/location-types`, `GET /locations/:id`, `GET /locations/:id/related`, `POST /locations/:id/toggle-favourite`.
- **Booking Tier-2 DB Concurrency & Sweep-Line (`FR-4.1`, `NFR-01`)**: `BookingRepository` implements `seedLocationAvailabilities` (`INSERT IGNORE`), `lockLocationAvailabilities` (`SELECT ... FOR UPDATE` ordered by `date ASC`), `findOverlappingActiveBookings`, `computeAvailableRoomsFromData` (Sweep-Line peak concurrent rooms with `bufferMinutes` & `NIGHTLY` 14:00–12:00 window), and `PaymentPricingService` (15% deposit calculation for `HOURLY` and `NIGHTLY`).
- **PayOS & Webhook Core (`FR-4.2`)**: `PayOSService` wraps `@payos/node` (`createPaymentLink`, `cancelPaymentLink`, `verifyWebhook` HMAC-SHA256); `BookingProcessService.createCheckout` runs `prepareCheckoutData` (`@Transactional()`) before external PayOS RPC; `tb_payos_webhook_event` enforces `IDX_tb_payos_webhook_event_key` unique constraint.
- **Reviews Core (`UC-06.1`, `UC-06.2`, `UC-06.4`, `UC-10.3`)**: `LocationReviewController` & `LocationReviewService` (`GET /location-reviews/location/:locationId`, `POST /location-reviews` for `COMPLETED` booking with `UQ_location_review_booking`, `PATCH /location-reviews/:id/reply` verifying `location.ownerId === ownerId`, `PATCH /location-reviews/:id/visibility` recalculating `averageRating`).
- **Owner Location & Cloudinary (`UC-07.1`, `UC-07.3`, `UC-07.4`)**: `POST /owner/location`, `GET /owner/location`, `PATCH /owner/location/:id`, `POST /upload/signature`, `POST /upload/image`, `POST /upload/video`.
- **Admin Owners & Locations List (`UC-09.3`, `UC-09.4`)**: `GET /admin/owners`, `PATCH /admin/owners/:userId/status`, `GET /admin/locations`.

---

## P0 (Blocker / Security / Core Flow)

### 1. BE-01: JWT Audience (`aud`: `"client"` vs `"cms"`) Isolation & Platform/Role Guard
- **Status**: `[RESOLVED on 001-uc01-account-management]`
- **Spec Ref**: `UC-01.1`, `FR-1.2`, `NFR-03`, `EXP-05`, Tuần 5 §3.4 & §5.2, Constitution III
- **Resolution**: Added `aud` (`'client' | 'cms'`, default `'client'`) to `SignInRequestDto`, `JwtPayload`, `AuthService.signIn`/`refreshToken`, `JwtStrategy`, `RolesGuard` (`@Audience`), and `StreamAuthService`. Verified via unit tests and `UC-01.1` E2E specs.

### 2. BE-02: Sign-Up Bypasses Email OTP & Sign-In Skips `isEmailVerified`
- **Status**: `[RESOLVED on 001-uc01-account-management]`
- **Spec Ref**: `UC-01.1` (Alt 3a), `UC-01.6` (Steps 3–5), `FR-1.1`
- **Resolution**: `AuthService.signUp` now sets `isEmailVerified: false` and dispatches `OtpPurpose.REG`; `POST /auth/verify-email` activates verified emails, and `AuthService.signIn` / `refreshToken` / `JwtStrategy` / `StreamAuthService` enforce `isEmailVerified`. Verified via unit + `UC-01.6` E2E specs.

### 3. BE-03: QR Digital Ticket Issuance, Check-in Scanner & Check-out Flow
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-05.1`, `UC-05.2`, `UC-05.3`, `FR-5.1`, `FR-5.2`, `EXP-05`, Tuần 5 §3.3, §4.2 (`tb_booking`), §5.2 (`GET /booking/:bookingCode/ticket`, `POST /booking/check-in`, `POST /booking/complete`)
- **Code Evidence**:
  - `src/assets/enum/payment.enum.ts` (`BookingStatus`) defines only `CREATED = 0, PENDING_PAYMENT = 1, CONFIRMED = 2, CANCELLED = 3, COMPLETED = 4`; `CHECKED_IN` does not exist.
  - `src/entities/booking.entity.ts` (`TBBooking`) lacks `qrTicketToken` (`UK`) and `checkedInAt`.
  - `src/controllers/booking.controller.ts` (`BookingController`) only has `getAvailableRooms`, `getUserBookings`, and `createBooking`. None of `GET /booking/:bookingCode/ticket`, `POST /booking/check-in`, or `POST /booking/complete` exist, and `BookingProcessService.processWebhookTransaction()` never generates `qrTicketToken` upon `CONFIRMED`. Because nothing transitions bookings to `COMPLETED`, `LocationReviewService.createReview` is also unreachable in production.
- **Required Action**: Add `CHECKED_IN` status, `qrTicketToken` & `checkedInAt` columns, signed QR token generation on `CONFIRMED`, ticket retrieval endpoint, and CMS-scoped check-in/check-out endpoints validating signature, owner ownership, status, and check-in window.

### 4. BE-04: Anti-Self-Booking Check & Server-Side `totalAmount` Calculation
- **Status**: `[RESOLVED on 004-uc04-booking-payment]`
- **Spec Ref**: `UC-04.1`, Tuần 5 §3.4 & §5.2, `EXP-05`, Constitution III
- **Resolution**: `src/services/booking.service.ts:123-150` verifies `isActive && !isLocked`, rejects `location.ownerId === userId` with `403 Forbidden`, and computes `totalAmount` strictly server-side.

### 5. BE-05: Public Location Search/Detail Ignores `isActive`/`isLocked` & Filters
- **Status**: `[RESOLVED on 003-uc03-location-discovery]`
- **Spec Ref**: `UC-03.1`, `UC-03.2` (Alt 2a), `UC-07.5`, `UC-10.1`, `FR-3.1`
- **Resolution**: `src/repositories/location.repository.ts` and `src/dtos/location/getLocations.dto.ts` enforce `isActive = true AND isLocked = false` on public searches/detail/related, match `keyword` accent-insensitively on both `location.name` and address, and support `serviceIds` (`ALL` match) and geo/range filters.

### 6. BE-06: Hold-Slot TTL Mismatch (17m vs 10m), Checkout Expiry Validation & Scheduler Architecture
- **Status**: `[RESOLVED on 004-uc04-booking-payment]`
- **Spec Ref**: `UC-04.1` (Alt 4a), `UC-04.2` (Alt 1a), `FR-4.1`, `FR-4.3`, `NFR-04`, `EXP-04`, Tuần 5 §3.1 & §3.2b, Constitution II
- **Resolution**: Standardized `HOLD_SLOT_TTL_MS = 600_000` (10m) with `TBBooking.holdExpiresAt`, dedicated `src/services/booking-expiration.scheduler.ts`, `lockBooking(id, true)` (`SKIP LOCKED`), checkout expiry validation prior to PayOS RPC, and `NotificationWriter.stage` on expiration.

### 7. BE-07: Two-Tier Hold-Slot Tier-1 Cache (`TTL = 600s`) & Concurrent Webhook Race Handling
- **Status**: `[RESOLVED on 004-uc04-booking-payment]`
- **Spec Ref**: `FR-4.1`, `FR-4.2`, `NFR-01`, `EXP-01`, `EXP-03`, Tuần 5 §3.2b, Constitution II
- **Resolution**: Added process-local Tier-1 cache `src/services/hold-slot-cache.service.ts` (`TTL = 600s`, single-instance; Redis upgrade documented via `ponytail:` comment) and idempotent `BookingProcessService.processWebhookTransaction` + `tryInsertWebhookEvent` (live E2E verified 20/20 concurrent duplicate webhooks return HTTP 200).

### 8. BE-08: Paid Cancellation Refund Calculation & Policy Bugs
- **Status**: `[RESOLVED on 004-uc04-booking-payment]`
- **Spec Ref**: `UC-04.3`, `UC-04.4`, `FR-4.4`, Tuần 5 §5.2 (`POST /transactions/cancel-booking`)
- **Resolution**: `src/utils/refund.util.ts:3-14` computes `100%` (`>= 72h`), `50%` (`24h–72h`), `0%` (`< 24h`) from exact `bookingStartTime` (or `14:00+07:00` for nightly); `src/services/bookingProcess.service.ts:576-629` bases refunds on `payment.amount` (15% deposit), skips bank requirement & refund record creation for `0%`, and `src/services/booking.service.ts:413-423` restricts cancellable statuses.

### 9. BE-09: SSE Stream Security & Token Logging Vulnerability
- **Status**: `[RESOLVED on 001-uc01-account-management]`
- **Spec Ref**: `UC-01.2`, `UC-02.3`, `UC-04.2`, `NFR-03`
- **Resolution**: Removed raw token `console.log` in `BookingProcessController`, replaced inline `assertStreamToken` in both `NotificationController` and `BookingProcessController` with `StreamAuthService` (`tb_token_blacklist`, `ACTIVE`, `isEmailVerified`, `aud`, `session.revoked` stream termination), and enforced payment ownership on `/transactions/stream`.

---

## P1 (Required UC / Endpoint / Schema)

### 10. BE-10: Direct Owner Registration, `POST /users/me/owner-request` & `tb_owner_application`
- **Status**: `[PARTIAL — UC-01.7 Resolved; UC-09.3/UC-09.4 Admin Review Pending]`
- **Spec Ref**: `UC-01.7`, `UC-09.3`, `UC-09.4`, `FR-1.4`, `FR-9.2`, Tuần 5 §4.2 (`tb_owner_application`), §5.2
- **Code Evidence**:
  - **Resolved (`001-uc01-account-management`)**: Added `TBOwnerApplication` (`tb_owner_application` + migration `1786000000000-Uc01OtpAndOwnerApplication.ts`), enabled `POST /users/me/owner-request` and `POST /auth/owner-register` with `OWN` Email OTP + Admin notification dispatch.
  - **Remaining (`UC-09.3` / `UC-09.4`)**: `PENDING` `409 Conflict` guard, `TBOwnerApplication` `reviewedBy`/`reviewedAt` update, and in-app/SSE/FCM `OWNER_APPLICATION_DECIDED` notification are implemented (`src/services/admin/owner.service.ts:59-104`). Remaining: join `tb_owner_application` in `GET /admin/owners`, add `rejectReason` to `UpdateOwnerStatusRequestDto` & persistence, and send SMTP approval/rejection email.
- **Required Action**: Update Admin owner review flow (`UC-09.3` / `UC-09.4`) to persist review state in `tb_owner_application` with `rejectReason` and multi-channel notifications.

### 11. BE-11: Owner Bookings List, Real-Time Calendar & Full Location/Pricing Management
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-07.1`–`UC-07.7`, `FR-7.1`–`FR-7.3`, Tuần 5 §4.2 (`tb_location_pricing`), §5.2 (`GET /owner/bookings`, `GET /owner/calendar`, `PATCH /owner/location/:id`)
- **Code Evidence**:
  - `src/controllers/owner/location.controller.ts` lacks `GET /owner/bookings` and `GET /owner/calendar`.
  - `src/dtos/location/createLocation.dto.ts` omits `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`; `src/dtos/location/updateLocation.dto.ts` omits `isActive`, `maxGuestCount`, `locationTypeId`, `address`, `services`, `media`.
  - `src/repositories/location.repository.ts:860-900` (`updateOwnerLocation`) neither prevents re-enabling an Admin-locked location nor checks active bookings when reducing `quantity`.
  - `tb_location_pricing` (`HOUR`/`NIGHT`/`PKG`, `minDuration`, `durationHours`, `startHour`, `endHour`, `dayType`) does not exist in `src/entities/`.
- **Required Action**: Implement `GET /owner/bookings`, `GET /owner/calendar`, `tb_location_pricing` CRUD, full `UpdateLocationRequestDto`, and lock/capacity guards.

### 12. BE-12: Revenue Statistics, Dashboards & Excel/CSV Export
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-08.1`, `UC-08.2`, `UC-08.3`, `FR-8.1`, `FR-8.2`, Tuần 5 §5.2 (`GET /owner/reports/revenue`, `GET /owner/dashboard`, `GET /admin/reports/overview`, `GET /admin/dashboard`, `GET /*/reports/export`)
- **Code Evidence**: No report or dashboard controllers/services/DTOs exist in `src/controllers/` or `src/services/`, and `package.json` includes no Excel/CSV export dependency.
- **Required Action**: Implement Owner & Admin dashboard/report endpoints and Excel/CSV export endpoints.

### 13. BE-13: Admin User Management & Account Lock/Unlock
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-09.1`, `UC-09.2`, `FR-9.1`, Tuần 5 §5.2 (`GET /admin/users`, `PATCH /admin/users/:id/status`)
- **Code Evidence**: `src/modules/admin.module.ts` only registers `OwnerController` and `LocationController`. No `GET /admin/users` or `PATCH /admin/users/:id/status`, self-lock guard, active session revocation, or user lock notification exists.
- **Required Action**: Implement Admin user listing, search/filter, status lock/unlock with self-lock protection, token revocation, and user notification.

### 14. BE-14: Admin Location Lock/Unlock (`isLocked`)
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-10.1`, `FR-10.1`, Tuần 5 §4.2 (`tb_location`), §5.2 (`PATCH /admin/locations/:id/status`)
- **Code Evidence**: `TBLocation.isLocked` (`src/entities/location/location.entity.ts:93-94`, migration `1797552000000-uc03-location-is-locked.ts`), `getAdminLocations` returning `isLocked`, and public/booking lock enforcement exist. Remaining: `PATCH /admin/locations/:id/status` in `src/controllers/admin/location.controller.ts` with `lockReason` and Owner notification.

### 15. BE-15: Admin Refund Reconciliation & Disbursement
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-10.4`, `FR-10.3`, Tuần 5 §4.2 (`tb_refund_request`), §5.2 (`GET /admin/refunds`, `PATCH /admin/refunds/:id`)
- **Code Evidence**: `TBRefundRequest` entity exists (`src/entities/refund_request.entity.ts`), **but** no admin controller/service/repository endpoints exist for `GET /admin/refunds` or `PATCH /admin/refunds/:id` (`COMPLETED`/`REJECTED`, updating `TBPayment` to `REFUNDED`, and notifying Customer).
- **Required Action**: Implement Admin refund queue listing and disbursement/rejection endpoints with audit fields (`processedBy`, `processedAt`) and customer notifications.

### 16. BE-16: Catalog Management (`tb_location_type` & `tb_service`)
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-10.2`, `FR-10.1`, Tuần 5 §4.2 (ERD #8 & #11), §5.2 (`GET /services`, `POST /services`)
- **Code Evidence**:
  - `src/controllers/service.controller.ts` (`POST /services`) has no `@Role(UserRole.ADMIN)` guard and lacks `PATCH /services/:id`.
  - `src/entities/service.entity.ts` (`TBService`) lacks `icon`, `isActive`, `createdAt`.
  - `src/entities/location/location_type.entity.ts` (`TBLocationType`) lacks `isActive` and `UK(code)`, and no Admin CRUD endpoints exist for location types.
- **Required Action**: Guard service mutations to Admin, align `TBService`/`TBLocationType` columns, and add Admin CRUD endpoints for both catalogs.

### 17. BE-17: Review Violation Reporting, Anti-Self-Review & Star Breakdown
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-06.1`–`UC-06.4`, `UC-10.3`, `FR-6.1`–`FR-6.3`, Tuần 5 §3.4, §4.2 (`tb_location_review`, `tb_review_report`), §5.2 (`POST /location-reviews/:id/report`)
- **Code Evidence**:
  - `tb_review_report` entity, `POST /location-reviews/:id/report`, and Admin report queue/resolution (`PENDING`/`RESOLVED`/`DISMISSED`) are missing.
  - `src/services/location-review.service.ts` (`createReview`) does not explicitly verify `location.ownerId !== userId` or notify Owner; `replyReview` already notifies Customer (`NotificationType.REVIEW_REPLIED`, `lines 107-117`) and enforces `@Audience('cms')`, but still does not populate `repliedAt`.
  - `src/dtos/location-review.dto.ts` lacks star rating filter (`rating`) and star distribution breakdown.
- **Required Action**: Implement `tb_review_report` + report/moderation endpoints, anti-self-review guard, review/reply notifications, `repliedAt`, and rating breakdown filters.

### 18. BE-18: Firebase FCM Push, `EventEmitter2` Domain Events & Lifecycle Notifications
- **Status**: `[RESOLVED]` trong phạm vi backend UC-02
- **Spec Ref**: `UC-02.1`–`UC-02.4`, `FR-2.1`–`FR-2.3`, Tuần 5 §3.1, §4.2 (`tb_notification`), Constitution I
- Lịch sử lưu theo giao dịch nghiệp vụ và sự kiện SSE/FCM phát sau commit. API hỗ trợ `type`, `unreadCount`, kiểm tra phiên SSE và đăng ký FCM theo contract đã duyệt.
- Sự kiện check-in, check-out và đánh giá phụ thuộc các use case nghiệp vụ tương ứng. Push FCM qua thiết bị thật thuộc đợt tích hợp mobile. [Ma trận sự kiện UC-02](../specs/002-uc02-notification-management/contracts/notification-events.md)

### 19. BE-19: User Profile Avatar/Update, Refresh Token Rotation & Logout Edge Cases
- **Status**: `[RESOLVED on 001-uc01-account-management]`
- **Spec Ref**: `UC-01.1`, `UC-01.2`, `UC-01.4`, `FR-1.2`, `FR-1.3`
- **Resolution**: Added `avatarUrl` and phone regex to `UpdateCurrentUserRequestDto` (`PATCH /users/me`), consistently issued `refreshToken` on `signIn`, made `@Public() POST /auth/logout` idempotent with JWT signature verification (`ignoreExpiration: true`) + `orIgnore()` blacklist insertion.

### 20. BE-20: 21-Table 3NF Schema & Migration Completeness
- **Status**: `[MISMATCH]`
- **Spec Ref**: Tuần 5 §4.1 & §4.2 (ERD Tables #1–#21), Constitution IV
- **Code Evidence**:
  - `20` entity classes exist in `src/data-source.ts:45-66` (including `TBOwnerApplication` added in UC-01); missing `tb_location_pricing` and `tb_review_report`.
  - `TBUserDefault.userProfileId` (`src/entities/user/user_default.entity.ts:42`) is `@Column` (not `@PrimaryColumn`).
  - `TBBooking.holdExpiresAt`, `TBPayment.paidAt`, `TBOTP.purpose/isUsed`, and `TBNotification.type/eventKey` now exist. Remaining column/index gaps: `tb_booking` (`qrTicketToken`, `checkedInAt`, `pricingId`), `tb_payment.payosOrderCode` (`int` vs `bigint`), `tb_payos_webhook_event.paymentId` FK, `tb_refund_request` (`UK(bookingId)`, `processedBy`, `processedAt`), `tb_location_review.repliedAt`, `tb_service` & `tb_location_type` columns.
  - Baseline migration `src/migrations/1770000000000-initial-schema.ts` exists and `1782415606483-$npm_config_name.ts:7-15` guards `DROP COLUMN availableCount` with `hasColumn`. Legacy `$npm_config_name` filenames remain, and `TYPEORM_SYNC` must remain `false` in production (`src/data-source.ts:71`).
- **Required Action**: Align entities with the 21-table 3NF ERD, clean up broken migrations, generate complete baseline/incremental migrations, and disable `synchronize` in production.

---

## P2 (Architecture / Testing / Infra / Hygiene)

### 21. BE-21: `IPaymentGateway` Abstraction & Layering Cleanup
- **Status**: `[PARTIAL]`
- **Spec Ref**: Tuần 5 §3.1, Constitution I
- **Code Evidence**: `IPaymentGateway` (`src/common/interfaces/payment-gateway.interface.ts:13-23`) is implemented by `PayOSService` (`src/services/payos.service.ts:43`), injected in `BookingProcessService` (`src/services/bookingProcess.service.ts:70`), and removed from `PaymentService` (`src/services/payment.service.ts:21-27`). Minor remaining debt: `DataSource` is still injected in `BookingProcessService:67`, `BookingService:44`, `PaymentService:26`, and `MailService` in `PaymentService:24`.
- **Required Action**: Optionally finish removing remaining `DataSource`/`MailService` direct couplings.

### 22. BE-22: Automated Test Coverage & Jest Scripts
- **Status**: `[RESOLVED baseline]`
- **Spec Ref**: Constitution V, Tuần 5 §7
- **Resolution**: `19` unit `*.spec.ts` files in `src/`, `8` E2E `*.e2e-spec.ts` files in `test/`, and `"test"` / `"test:e2e"` scripts exist in `package.json:23-24` (UC-01–UC-04 all pass unit + mocked + live MySQL E2E). Continue adding tests per UC for `UC-05`–`UC-10`.

### 23. BE-23: Docker Containerization & JMeter/k6 Load-Test Suite
- **Status**: `[MISSING]`
- **Spec Ref**: `NFR-01`–`NFR-05`, Tuần 5 §7.1 & §7.2 (`EXP-01`–`EXP-05`)
- **Code Evidence**: No `Dockerfile`, `docker-compose.yml`, `.dockerignore`, Apache JMeter `.jmx`, or `k6` scripts exist in `d:\DATN\CODE\be-datn`.
- **Required Action**: Add Docker Compose setup (Backend + MySQL 8.0 + Redis) and JMeter/k6 experiment scripts for `EXP-01`–`EXP-05`.

### 24. BE-24: OTP Purpose/Email Validation, Upload RBAC Guard & CORS Policy
- **Status**: `[PARTIAL — OTP Purpose/Email Validation Resolved; Upload RBAC & CORS Pending]`
- **Spec Ref**: `UC-01.5`–`UC-01.7`, `UC-07.4`, `NFR-03`, ERD #4 (`tb_otp`)
- **Code Evidence**:
  - **Resolved (`001-uc01-account-management`)**: `OtpService` + `OtpRepository` now enforce `OtpPurpose` (`REG`/`RESET`/`OWN`), pre-check email existence/uniqueness, generate `[100000, 1000000)` (`100000`–`999999`), and mark `TBOTP.isUsed = true` instead of deleting records.
  - **Remaining (`UC-07.4`, `NFR-03`)**: `src/controllers/cloudinary.controller.ts` still needs `@Role(...)` RBAC guard on `POST /upload/*`, and `src/main.ts` still configures `origin: '*'`.
- **Required Action**: Enforce RBAC on upload routes (`UC-07.4`) and restrict CORS origins via environment config.

## Kiểm chứng UC-02 · 2026-12-18

- BE-18 đã xử lý trong phạm vi backend. Phần xác thực stream thông báo của BE-09 được kiểm chứng với phiên sai audience, hết hạn, thu hồi và đăng xuất đồng thời lúc mở stream.
- Các luồng UC-02 đã qua kiểm thử trên schema MySQL tạm hoặc fixture phù hợp. [Bằng chứng kiểm thử](task.md#kiểm-chứng-uc-02--2026-12-18)

## Cross-Repo Contract Checkpoints (Post-UI Freeze 2026-12-21)

- **`UC-01.7` OTP conflict**: `POST /users/me/owner-request` requires `otp` or `verificationToken` (`src/dtos/user/ownerRequest.dto.ts:45-51`), whereas `fe-datn` (`5c02d65`) stripped OTP from logged-in owner upgrade. Align product decision before FE/BE live integration.
- **`UC-05` QR ticket & check-in/out**: Define and implement `GET /booking/:bookingCode/ticket`, `POST /booking/check-in`, and `POST /booking/complete` to replace FE's fabricated `STH-QR.*` token (`DigitalQrTicketModal`) and align with CMS `QrCheckInOutModal` payloads.
- **`UC-07.5` / `UC-10.1` status endpoints**: Align whether Owner pause/resume uses `PATCH /owner/location/:id` (`isActive`) or `PATCH /owner/location/:id/status`, and implement `PATCH /admin/locations/:id/status` (`isLocked`, `lockReason`).
- **`UC-10.2` catalog CRUD**: Confirm exact routes/response shapes for `/locations/location-types` and `/services` (`PATCH`/`DELETE` + bare array vs `{ data }`) against CMS `AdminCategoriesPage`.
- **`UC-10.4` refund schema**: Expose `tb_refund_request` canonical fields (`totalAmount`, `refundPercentage`, `refundAmount`, `cancellationFee`, `accountNumber`, `accountHolder`) and align CMS `AdminRefundsPage` (currently bound to `CmsMockRefund`).
