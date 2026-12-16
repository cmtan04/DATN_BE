# Gap Analysis — Backend API (`be-datn`)

- **Repository**: `CODE/be-datn`
- **Analysis Date**: `2026-12-16`
- **Reference Specs**:
  - `Báo cáo/Tuần 4/Tuan_04_Phan_tich_yeu_cau_SRS.md` (SRS)
  - `Báo cáo/Tuần 5/Tuan_05_Thiet_ke_he_thong.md` (System Design)
- **Constitution**: `.specify/memory/constitution.md` (`v1.0.0`)

## Summary

| Priority | `[MISSING]` | `[PARTIAL]` | `[MISMATCH]` | Total |
| :--- | :---: | :---: | :---: | :---: |
| **P0** | 3 | 2 | 4 | **9** |
| **P1** | 6 | 4 | 1 | **11** |
| **P2** | 1 | 2 | 1 | **4** |
| **Total** | **10** | **8** | **6** | **24** |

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
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-01.1`, `FR-1.2`, `NFR-03`, `EXP-05`, Tuần 5 §3.4 & §5.2, Constitution III
- **Code Evidence**:
  - `src/dtos/auth/signIn.dto.ts` (`SignInRequestDto`) only accepts `email`, `password`, `rememberMe`; no audience/client scope field (`"client"` | `"cms"`) exists.
  - `src/dtos/jwt.dto.ts` (`JwtPayload`) has no `aud` property.
  - `src/services/auth.service.ts` (`AuthService.signIn`, `AuthService.refreshToken`) issues JWTs without `aud` and does NOT block `UserRole.ADMIN` (`0`) from signing into `"client"` or `UserRole.USER` (`2`) from signing into `"cms"`.
  - `src/common/jwt/jwt.strategy.ts` (`JwtStrategy.validate`) and `src/common/guards/role.guard.ts` (`RolesGuard.canActivate`) never validate `aud`, allowing a `"client"` token of an `Owner` (`1`) to invoke `/owner/*` CMS APIs instead of returning `403 Forbidden`.
- **Required Action**: Add `aud` (`"client"` | `"cms"`) to sign-in/refresh token issuance and enforce audience + role matrix validation in `JwtStrategy` / `RolesGuard`.

### 2. BE-02: Sign-Up Bypasses Email OTP & Sign-In Skips `isEmailVerified`
- **Status**: `[MISMATCH]`
- **Spec Ref**: `UC-01.1` (Alt 3a), `UC-01.6` (Steps 3–5), `FR-1.1`
- **Code Evidence**:
  - `src/services/auth.service.ts:56` (`AuthService.signUp`) hardcodes `isEmailVerified: true` and creates an immediately active account without verifying OTP.
  - `src/services/auth.service.ts:67-78` (`AuthService.signIn`) checks `user.status !== UserStatus.ACTIVE` but never checks `user.isEmailVerified`, issuing tokens even when email is unverified.
- **Required Action**: Require 6-digit OTP verification during registration (`purpose: REG`) before setting `isEmailVerified = true`, and block sign-in for unverified accounts.

### 3. BE-03: QR Digital Ticket Issuance, Check-in Scanner & Check-out Flow
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-05.1`, `UC-05.2`, `UC-05.3`, `FR-5.1`, `FR-5.2`, `EXP-05`, Tuần 5 §3.3, §4.2 (`tb_booking`), §5.2 (`GET /booking/:bookingCode/ticket`, `POST /booking/check-in`, `POST /booking/complete`)
- **Code Evidence**:
  - `src/assets/enum/payment.enum.ts` (`BookingStatus`) defines only `CREATED = 0, PENDING_PAYMENT = 1, CONFIRMED = 2, CANCELLED = 3, COMPLETED = 4`; `CHECKED_IN` does not exist.
  - `src/entities/booking.entity.ts` (`TBBooking`) lacks `qrTicketToken` (`UK`) and `checkedInAt`.
  - `src/controllers/booking.controller.ts` (`BookingController`) only has `getAvailableRooms`, `getUserBookings`, and `createBooking`. None of `GET /booking/:bookingCode/ticket`, `POST /booking/check-in`, or `POST /booking/complete` exist, and `BookingProcessService.processWebhookTransaction()` never generates `qrTicketToken` upon `CONFIRMED`. Because nothing transitions bookings to `COMPLETED`, `LocationReviewService.createReview` is also unreachable in production.
- **Required Action**: Add `CHECKED_IN` status, `qrTicketToken` & `checkedInAt` columns, signed QR token generation on `CONFIRMED`, ticket retrieval endpoint, and CMS-scoped check-in/check-out endpoints validating signature, owner ownership, status, and check-in window.

### 4. BE-04: Anti-Self-Booking Check & Server-Side `totalAmount` Calculation
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-04.1`, Tuần 5 §3.4 & §5.2, `EXP-05`, Constitution III
- **Code Evidence**:
  - `src/services/booking.service.ts:101-116` (`BookingService.createBooking`) selects `{ id, quantity, price, hourlyPrice, nightlyPrice, minHours, bufferMinutes }` — omitting `ownerId`, `isActive`, `isLocked`, and never checking `location.ownerId === userId` (`403 Forbidden`).
  - `src/services/booking.service.ts:194` persists `totalAmount: payload.totalAmount` directly from `CreateBookingRequestDto` instead of computing `totalAmount` server-side from location pricing, creating a price-tampering vulnerability.
- **Required Action**: Enforce `location.ownerId !== userId`, verify `location.isActive && !location.isLocked`, and compute `totalAmount` strictly server-side.

### 5. BE-05: Public Location Search/Detail Ignores `isActive`/`isLocked` & Filters
- **Status**: `[MISMATCH]`
- **Spec Ref**: `UC-03.1`, `UC-03.2` (Alt 2a), `UC-07.5`, `UC-10.1`, `FR-3.1`
- **Code Evidence**:
  - `src/repositories/location.repository.ts:177-274` (`LocationRepository.baseQueryBuilder`) has no `location.isActive = true` / `isLocked = false` filter for public queries (`ownerId === undefined`).
  - `LocationRepository.getLocationDetail()` (`lines 371-413`) does not reject inactive/locked locations (`UC-03.2` Alt 2a).
  - `baseQueryBuilder` (`line 246`) filters `keyword` only against `address.normalFullAddress`, ignoring `location.name`.
  - `GetLocationsQueryDto` (`src/dtos/location/getLocations.dto.ts`) defines unused `startDate`/`endDate` and lacks `serviceIds` / `hourlyPrice` / `nightlyPrice` filters/fields.
- **Required Action**: Filter public queries by `isActive = true` and `isLocked = false`, match `keyword` against both `location.name` and address, and support amenity/date filters.

### 6. BE-06: Hold-Slot TTL Mismatch (17m vs 10m), Checkout Expiry Validation & Scheduler Architecture
- **Status**: `[MISMATCH]`
- **Spec Ref**: `UC-04.1` (Alt 4a), `UC-04.2` (Alt 1a), `FR-4.1`, `FR-4.3`, `NFR-04`, `EXP-04`, Tuần 5 §3.1 & §3.2b, Constitution II
- **Code Evidence**:
  - `src/services/bookingProcess.service.ts:412` (`handleExpiredBookings`) uses `Date.now() - 17 * 60 * 1000` (17 minutes) instead of 10 minutes (`600s`).
  - `src/entities/booking.entity.ts` (`TBBooking`) lacks `holdExpiresAt`, and `BookingProcessService.prepareCheckoutData()` (`lines 97-135`) never checks whether the 10-minute hold window has expired before creating a PayOS payment link (`UC-04.2` Alt 1a).
  - `@Cron(CronExpression.EVERY_MINUTE)` resides inside `BookingProcessService` (`line 410`) rather than a dedicated `BookingExpirationScheduler`, and `BookingRepository.findExpiredBookings()` (`lines 292-305`) has no distributed lock (`Redis Lock`) or `FOR UPDATE SKIP LOCKED`.
  - `expireSingleBooking()` (`lines 449-465`) emits no SSE event when restoring availability, and `BookingService.restoreBookingAvailabilities` throws if `tb_location_availability` row count mismatches.
- **Required Action**: Standardize TTL to 10 minutes with `holdExpiresAt`, reject expired checkouts, extract `BookingExpirationScheduler` with distributed/skip-lock safety, and emit SSE availability updates on expiration.

### 7. BE-07: Two-Tier Hold-Slot Tier-1 Cache (`TTL = 600s`) & Concurrent Webhook Race Handling
- **Status**: `[PARTIAL]`
- **Spec Ref**: `FR-4.1`, `FR-4.2`, `NFR-01`, `EXP-01`, `EXP-03`, Tuần 5 §3.2b, Constitution II
- **Code Evidence**:
  - Tier-2 MySQL pessimistic locking (`seedLocationAvailabilities` + `lockLocationAvailabilities` + Sweep-Line) exists in `src/repositories/booking.repository.ts`, **but** Tier-1 In-Memory/Redis Cache (`TTL = 600s`) pre-check is absent (no Redis/CacheManager dependency in `package.json`).
  - In `src/services/bookingProcess.service.ts:152-156, 207-210` (`handleWebhook`), idempotency is checked via `findWebhookEvent()` before `@Transactional()` without catching `ER_DUP_ENTRY` on `IDX_tb_payos_webhook_event_key`; under 20 concurrent identical webhooks (`EXP-03`), racing requests fail into `catch` and return HTTP 400 instead of idempotent success.
- **Required Action**: Add Tier-1 cache pre-check (`TTL = 600s`) and handle duplicate webhook key constraint cleanly inside the transaction to return idempotent 200 OK.

### 8. BE-08: Paid Cancellation Refund Calculation & Policy Bugs
- **Status**: `[MISMATCH]`
- **Spec Ref**: `UC-04.3`, `UC-04.4`, `FR-4.4`, Tuần 5 §5.2 (`POST /transactions/cancel-booking`)
- **Code Evidence**:
  - `src/utils/refund.util.ts:5-18` (`calculateRefundPercentage`) takes `bookingStartDate`, forces `startDate.setUTCHours(7, 0, 0, 0)`, and ignores `booking.startTime` — inaccurate for `HOURLY` bookings.
  - `src/services/bookingProcess.service.ts:343-406` (`handlePaidCancellation`): computes `totalAmount` from `booking.totalAmount` (100% booking price) instead of `payment.amount` (15% deposit actually paid); calls `validateBankDetails` unconditionally, blocking `< 24h` (`0%`) cancellations without bank details; and still inserts a `TBRefundRequest` row when `refundPercentage === 0`.
  - `BookingService.validateBookingCanBeCancelled` (`src/services/booking.service.ts:287-291`) only rejects `CANCELLED`, allowing cancellation of `COMPLETED` (or `CHECKED_IN`) bookings.
- **Required Action**: Compute lead-time from exact start timestamp (`startDate` + `startTime`), base refund on `payment.amount`, skip bank requirement & refund record creation when `refundPercentage === 0`, and restrict cancellable statuses.

### 9. BE-09: SSE Stream Security & Token Logging Vulnerability
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-01.2`, `UC-02.3`, `UC-04.2`, `NFR-03`
- **Code Evidence**:
  - `src/controllers/bookingProcess.controller.ts:64` (`streamPaymentStatus`) runs `console.log('PAYLOAD:', { token, paymentId });`, leaking raw JWTs to logs.
  - Both `BookingProcessController.assertStreamToken()` (`lines 77-87`) and `NotificationController.assertStreamToken()` (`src/controllers/notification.controller.ts:81-95`) only call `this.jwtService.verify()`, skipping `tb_token_blacklist` (`jti`) revocation checks and `UserStatus.ACTIVE` validation.
  - `BookingProcessController.streamPaymentStatus` never verifies that `paymentId` belongs to `payload.sub` (IDOR on payment stream).
- **Required Action**: Remove token logging, enforce `tb_token_blacklist` + `ACTIVE` + `aud` validation via shared `SseJwtGuard`, and verify payment/user ownership on streams.

---

## P1 (Required UC / Endpoint / Schema)

### 10. BE-10: Direct Owner Registration, `POST /users/me/owner-request` & `tb_owner_application`
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-01.7`, `UC-09.3`, `UC-09.4`, `FR-1.4`, `FR-9.2`, Tuần 5 §4.2 (`tb_owner_application`), §5.2
- **Code Evidence**:
  - `src/controllers/user.controller.ts:27-32` and `src/services/user.service.ts:41-87` have `submitOwnerRequest` commented out; no direct unauthenticated owner registration endpoint exists.
  - `tb_owner_application` (`businessName`, `businessAddress`, `identityDocUrl`, `description`, `status`, `rejectReason`, `reviewedBy`, `reviewedAt`) does not exist in `src/entities/`.
  - `src/dtos/admin/owner.dto.ts` (`UpdateOwnerStatusRequestDto`) lacks `rejectReason`; `src/services/admin/owner.service.ts` (`updateOwnerStatus`) does not require `PENDING` state, does not require `rejectReason` on rejection, and does not send SMTP email or FCM push.
- **Required Action**: Implement `tb_owner_application`, enable `POST /users/me/owner-request` + direct owner registration with OTP, and enforce rejection reason + multi-channel notification on Admin review.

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
- **Status**: `[MISSING]`
- **Spec Ref**: `UC-10.1`, `FR-10.1`, Tuần 5 §4.2 (`tb_location`), §5.2 (`PATCH /admin/locations/:id/status`)
- **Code Evidence**: `src/controllers/admin/location.controller.ts` only implements `GET /admin/locations`; `src/entities/location/location.entity.ts` (`TBLocation`) lacks `isLocked`.
- **Required Action**: Add `isLocked` to `TBLocation` and implement `PATCH /admin/locations/:id/status` with lock reason and owner notification.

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
  - `src/services/location-review.service.ts` (`createReview`) does not explicitly verify `location.ownerId !== userId` or notify Owner; `replyReview` does not notify Customer or populate `repliedAt`.
  - `src/dtos/location-review.dto.ts` lacks star rating filter (`rating`) and star distribution breakdown.
- **Required Action**: Implement `tb_review_report` + report/moderation endpoints, anti-self-review guard, review/reply notifications, `repliedAt`, and rating breakdown filters.

### 18. BE-18: Firebase FCM Push, `EventEmitter2` Domain Events & Lifecycle Notifications
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-02.1`–`UC-02.4`, `FR-2.1`–`FR-2.3`, Tuần 5 §3.1, §4.2 (`tb_notification`), Constitution I
- **Code Evidence**:
  - `firebase-admin` is not in `package.json`; `src/services/notification.service.ts` has zero FCM push sending or invalid-token deactivation.
  - `NotificationService` has no `@OnEvent('payment.succeeded')` listener; `PaymentService` directly calls `MailService` instead of emitting domain events.
  - No in-app/SSE/FCM notifications are dispatched on booking creation/payment/expiration/cancellation, check-in/out, or review events.
  - `src/entities/notifications.entity.ts` (`TBNotification`) lacks `type`, and `GET /notifications/me` returns a plain array without `unreadCount`.
- **Required Action**: Integrate `firebase-admin` FCM dispatch, decouple mail/notifications via `EventEmitter2` (`payment.succeeded` & booking/review events), add `type` column, and return `unreadCount`.

### 19. BE-19: User Profile Avatar/Update, Refresh Token Rotation & Logout Edge Cases
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-01.1`, `UC-01.2`, `UC-01.4`, `FR-1.2`, `FR-1.3`
- **Code Evidence**:
  - `src/dtos/user/user.dto.ts` (`UpdateCurrentUserRequestDto`) only supports `fullName` and `phoneNumber` — cannot update `avatarUrl`.
  - `src/services/auth.service.ts`: `signIn` only returns `refreshToken` when `rememberMe` is `true` (`line 99`); `logout` (`lines 239-267`) uses `jwtService.decode()` instead of verifying signatures and calls `.insert()` without handling duplicate `jti` (`IDX_TOKEN_BLACKLIST_JTI` throws 500 if called twice).
- **Required Action**: Allow `avatarUrl` updates in `PATCH /users/me`, issue refresh tokens consistently per auth policy, and make `logout` idempotent with signature verification.

### 20. BE-20: 21-Table 3NF Schema & Migration Completeness
- **Status**: `[MISMATCH]`
- **Spec Ref**: Tuần 5 §4.1 & §4.2 (ERD Tables #1–#21), Constitution IV
- **Code Evidence**:
  - Only 18 table entities (split user tables = 19 entity classes in `src/data-source.ts`) exist vs 21 ERD tables: missing `tb_owner_application`, `tb_location_pricing`, `tb_review_report`.
  - `src/entities/user/user_default.entity.ts:42` mistakenly marks `userProfileId` with `@PrimaryColumn`, creating a composite PK `(id, userProfileId)`.
  - Column/index mismatches across `tb_otp`, `tb_notification`, `tb_location`, `tb_location_type`, `tb_service`, `tb_location_favourite`, `tb_location_availability` (missing `slotHour` in PK), `tb_booking`, `tb_payment` (`payosOrderCode` `int` vs `bigint`, missing `paidAt`), `tb_payos_webhook_event` (missing `paymentId` FK), `tb_refund_request` (missing `UK(bookingId)`, `processedBy`, `processedAt`), `tb_location_review` (missing `repliedAt`).
  - `src/migrations/` lacks initial base-table migrations (relying on `TYPEORM_SYNC=true` in `src/data-source.ts:63`) and contains placeholder files `1781090913316-$npm_config_name.ts` and `1782415606483-$npm_config_name.ts` (unconditional `DROP COLUMN availableCount`).
- **Required Action**: Align entities with the 21-table 3NF ERD, clean up broken migrations, generate complete baseline/incremental migrations, and disable `synchronize` in production.

---

## P2 (Architecture / Testing / Infra / Hygiene)

### 21. BE-21: `IPaymentGateway` Abstraction & Layering Cleanup
- **Status**: `[MISMATCH]`
- **Spec Ref**: Tuần 5 §3.1, Constitution I
- **Code Evidence**:
  - No `IPaymentGateway` interface exists. `src/services/bookingProcess.service.ts:38, 41` directly injects `PayOSService` and `DataSource` instead of delegating strictly to `PaymentService` -> `IPaymentGateway`.
  - `src/services/payment.service.ts:28-31` directly injects `PayOSService` (unused), `MailService`, and `DataSource`.
- **Required Action**: Introduce `IPaymentGateway` implemented by `PayOSService` and remove direct `DataSource`/`MailService`/`PayOSService` coupling from `BookingProcessService` and `PaymentService`.

### 22. BE-22: Automated Test Coverage & Jest Scripts
- **Status**: `[PARTIAL]`
- **Spec Ref**: Constitution V, Tuần 5 §7
- **Code Evidence**:
  - Only 1 spec file exists (`src/services/location-review.service.spec.ts`); zero tests cover `BookingService`, `BookingRepository` (Sweep-Line concurrency), `BookingProcessService`, `AuthService`, `JwtStrategy`/`RolesGuard`, or `PaymentPricingService`.
  - `package.json` omits `"test"`, `"test:watch"`, `"test:cov"`, and `"test:e2e"` scripts despite having `jest` and `supertest` installed.
- **Required Action**: Add unit/integration tests for critical booking, webhook, auth, and refund logic plus standard npm test scripts.

### 23. BE-23: Docker Containerization & JMeter/k6 Load-Test Suite
- **Status**: `[MISSING]`
- **Spec Ref**: `NFR-01`–`NFR-05`, Tuần 5 §7.1 & §7.2 (`EXP-01`–`EXP-05`)
- **Code Evidence**: No `Dockerfile`, `docker-compose.yml`, `.dockerignore`, Apache JMeter `.jmx`, or `k6` scripts exist in `d:\DATN\CODE\be-datn`.
- **Required Action**: Add Docker Compose setup (Backend + MySQL 8.0 + Redis) and JMeter/k6 experiment scripts for `EXP-01`–`EXP-05`.

### 24. BE-24: OTP Purpose/Email Validation, Upload RBAC Guard & CORS Policy
- **Status**: `[PARTIAL]`
- **Spec Ref**: `UC-01.5`–`UC-01.7`, `UC-07.4`, `NFR-03`, ERD #4 (`tb_otp`)
- **Code Evidence**:
  - `src/services/OTP.service.ts` does not validate `purpose` (`REG`/`RESET`/`OWN`) or email existence/uniqueness before sending, uses `crypto.randomInt(100000, 999999)` (excluding `999999`), and deletes OTPs on verify instead of marking `isUsed`.
  - `src/controllers/cloudinary.controller.ts` has no `@Role(...)` guard on `POST /upload/*`.
  - `src/main.ts:28-31` configures `origin: '*'` with `credentials: true`.
- **Required Action**: Validate OTP purpose/email, enforce RBAC on upload routes, and restrict CORS origins via environment config.
