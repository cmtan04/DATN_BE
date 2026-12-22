# Research & Technical Decisions — UC-04 (`004-uc04-booking-payment`)

- **Feature**: `004-uc04-booking-payment` (`UC-04.1`–`UC-04.5`)
- **Date**: 2026-12-18

## 1. Clarified Decisions (`Q-01`–`Q-03`)

- **`Q-01` (QR Ticket Deferral — Option A)**:
  - **Decision**: Defer `qrTicketToken`, `checkedInAt`, `BookingStatus.CHECKED_IN`, and `GET /booking/:bookingCode/ticket` to `UC-05` (`BE-03`).
  - **Rationale**: Keeps UC-04 focused on booking creation, 10m hold-slot, PayOS checkout/webhook, cancellation, deposit-based refund policy, and booking history without mixing check-in schema/endpoints.
  - **Alternatives considered**: Adding `qrTicketToken` column in UC-04 (premature without ticket verification endpoint) or pulling full `UC-05.1` into UC-04 (scope creep).

- **`Q-02` (Tier-1 Hold-Slot Cache — Option A)**:
  - **Decision**: Implement `HoldSlotCacheService` (`src/services/hold-slot-cache.service.ts`) as an in-process `Map`-backed TTL cache (`TTL = 600_000 ms`, matching the 10-minute hold window) injected into `BookingService` and `BookingProcessService` behind a small cache abstraction.
  - **Rationale**: Zero new dependencies (`package.json` and local/CI MySQL E2E require no Redis server), fast pre-check before opening Tier-2 MySQL pessimistic transactions, while Tier-2 `INSERT IGNORE` + `SELECT ... FOR UPDATE` + Sweep-Line remains the authoritative zero-overbooking guarantee. Includes a `ponytail:` ceiling comment noting Redis upgrade path for horizontal multi-instance scaling.
  - **Alternatives considered**: Adding `ioredis`/`cache-manager` (requires protected `package.json` changes and Redis runtime in E2E) or skipping Tier-1 entirely (misses fast pre-check requirement in `BE-07`).

- **`Q-03` (`0%` Refund Paid Cancellation Payment Status — Option A)**:
  - **Decision**: When a customer cancels a paid booking `< 24h` before check-in (`refundPercentage === 0`), `TBPayment.status` remains `PaymentStatus.PAID`, `TBBooking.status` becomes `BookingStatus.CANCELLED`, bank details are not required, and no `TBRefundRequest` row is created (`refundRequestId = null`).
  - **Rationale**: Accurately reflects settled, forfeited 15% deposits for UC-08 revenue reporting and UC-10 reconciliation instead of mislabeling paid funds as `CANCELLED`.
  - **Alternatives considered**: Setting `PaymentStatus.CANCELLED` on `< 24h` paid cancel (inaccurate financial state for settled deposits).

## 2. Gap & Bug Analysis Findings (`BE-04`, `BE-06`, `BE-07`, `BE-08`, `BE-21`, `UC-04.5`)

- **`BE-04` (Create Booking Security & Pricing)**:
  - Current `BookingService.createBooking` selects `{ id, quantity, price, hourlyPrice, nightlyPrice, minHours, bufferMinutes }` (missing `ownerId`, `isActive`, `isLocked`), does not reject past `startTime`/`startDate`, trusts `payload.totalAmount`, and uses `CreateBookingRequestDto` without `note`.
  - **Fix**: Select `ownerId`, `isActive`, `isLocked`; throw `NotFoundException` if missing/inactive/locked; throw `ForbiddenException` if `location.ownerId === userId`; validate past `startTime`/`startDate` (sharing validation with `getAvailableRooms`); compute `totalAmount = unitPrice * durationUnits * payload.roomNumber` server-side (`Pricing` aligned with `getAvailableRooms` & `PaymentPricingService`); accept optional `note` (`@MaxLength(2000)`) on `CreateBookingRequestDto` and optional/ignored `totalAmount` for backward client compatibility; set `holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000)`.

- **`BE-06` (10m Hold TTL, Checkout Expiry, Dedicated Scheduler & Availability Restore)**:
  - Current `BookingProcessService.handleExpiredBookings` has `@Cron(CronExpression.EVERY_MINUTE)` inline with `17 * 60 * 1000` cutoff and checks `booking.createdAt >= cutoff` instead of `holdExpiresAt`. `prepareCheckoutData` does not reject holds past 10 minutes. `BookingRepository.restoreAvailabilities` throws `Error('Failed to restore availabilities')` if `affected !== dateStrings.length` (problematic if a date row wasn't seeded or partial).
  - **Fix**:
    - Add `holdExpiresAt: Date | null` to `TBBooking` (`tb_booking.holdExpiresAt`).
    - Reject checkout in `prepareCheckoutData` when `(booking.holdExpiresAt ?? addMinutes(booking.createdAt, 10)).getTime() <= Date.now()` with `BadRequestException('Đơn đặt phòng đã hết thời gian giữ chỗ 10 phút')`.
    - Extract `@Injectable() BookingExpirationScheduler` (`src/services/booking-expiration.scheduler.ts`) with `@Cron(CronExpression.EVERY_MINUTE)` calling `bookingProcessService.handleExpiredBookings()`, and update expiration logic to use `holdExpiresAt <= now` (with fallback `createdAt < now - 10m` for legacy null rows) + `lockBooking(id, true)` (`FOR UPDATE SKIP LOCKED`), freeing Tier-1 hold cache on expire/cancel.
    - Make `restoreAvailabilities` clamp safely with `GREATEST(0, bookedCount - :rooms)` without throwing on missing/mismatched affected row counts, and pass `EntityManager` when running inside `@Transactional()`.

- **`BE-07` (Concurrent Duplicate Webhook Idempotency)**:
  - Current `processWebhookTransaction` checks `findWebhookEvent(eventKey)` then calls `createAndSaveWebhookEvent(eventKey, ...)`. Under 20 concurrent identical webhooks, multiple transactions pass `findWebhookEvent`, hit `ER_DUP_ENTRY` on `IDX_tb_payos_webhook_event_key`, and throw `HttpException(..., 400)`.
  - **Fix**: Use atomic `INSERT IGNORE` (`createQueryBuilder().insert().into(TBPayosWebhookEvent).values({ payosEventKey, type }).orIgnore().execute()`) inside the locked transaction. Check `insertResult.raw?.affectedRows === 0` (or `identifiers` / query fallback for non-MySQL drivers) and return `'duplicate'`, which maps to HTTP `200 { message: 'Webhook already processed' }`. Also persist `paidAt = new Date()` on `TBPayment` when `isSuccess` transitions `UNPAID -> PAID`.

- **`BE-08` (Refund Lead-Time, 15% Deposit Base & Cancellable States)**:
  - Current `calculateRefundPercentage(booking.startDate)` forces `07:00 UTC` (ignoring `booking.startTime` for `HOURLY`). `cancelLocked` computes refund against `booking.totalAmount` (100%) instead of `payment.amount` (15% deposit), requires bank details even for `0%`, and creates `TBRefundRequest` even when `refundPercentage === 0`. `validateBookingCanBeCancelled` only blocks `CANCELLED`.
  - **Fix**:
    - Update `calculateRefundPercentage(checkInAt: Date)` (or accept `bookingStartDate, startTime?` resolving exact check-in timestamp: `startTime` if provided, else `startDate` at `07:00 UTC` = `14:00` GMT+7) using `Math.floor` or exact hours threshold (`>= 72h -> 100`, `>= 24h -> 50`, `< 24h -> 0`). Wait: check existing formula — existing code used `Math.ceil((start.getTime() - now) / 3_600_000)`; wait: if `23h 50m` remains, `Math.ceil` gives `24` (wrongly qualifying `< 24h` as `24h`!). Use exact floating hours `(checkInMs - nowMs) / 3_600_000` (`>= 72 -> 100`, `>= 24 -> 50`, `< 24 -> 0`) so `< 24h` is strictly `< 24h` (`0%`).
    - In `cancelLocked`, compute `paidBaseAmount = Number(payment?.amount ?? 0)` (not `booking.totalAmount`), validate bank details & create `TBRefundRequest` ONLY when `isPaid && refundPercentage > 0`, and keep `PaymentStatus.PAID` when `isPaid && refundPercentage === 0`.
    - In `validateBookingCanBeCancelled`, reject `CANCELLED` and `COMPLETED` (and non-cancellable states beyond `CREATED`, `PENDING_PAYMENT`, `CONFIRMED`).

- **`BE-21` (`IPaymentGateway` Abstraction & Layering Cleanup)**:
  - Introduce `src/common/interfaces/payment-gateway.interface.ts` (`PAYMENT_GATEWAY` injection token + `IPaymentGateway` interface covering `createPaymentLink`, `cancelPaymentLink`, `verifyWebhook`, `retrievePaymentLink`).
  - `PayOSService implements IPaymentGateway`, provided via `{ provide: PAYMENT_GATEWAY, useExisting: PayOSService }` in `PayOSModule`.
  - `BookingProcessService` injects `@Inject(PAYMENT_GATEWAY) private readonly paymentGateway: IPaymentGateway` instead of concrete `PayOSService`.
  - Remove unused `PayOSService` injection from `PaymentService` (keeping `PaymentService` strictly focused on payment DB/events/pricing, while `MailService` stays only in the `@OnEvent('payment.succeeded')` listener).

- **`UC-04.5` (`GET /booking/me` Filter, Summary & Payment/Refund Join)**:
  - `BookingRepository.getUserBookings` had `if (queryDto.status)` which skipped `0` (`CREATED`), and `else if` branches omitting `0` and `1`, plus `summary.allCount` summed only `confirmed + completed + cancelled`.
  - **Fix**: Check `if (queryDto.status !== undefined && queryDto.status !== null)` and bind `booking.status = :status` uniformly. Count all user bookings for `allCount` plus `pendingCount` (`CREATED` + `PENDING_PAYMENT`), `confirmedCount`, `completedCount`, `cancelledCount`. Join latest `tb_payment` (subquery or `MAX(id)` per `bookingId`) and `tb_refund_request` (`bookingId`) so `UserBookingItemDto` includes `holdExpiresAt`, `paymentStatus`, `depositAmount`, `paidAt`, `refundStatus`, `refundAmount`.
