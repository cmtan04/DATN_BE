---

description: "Dependency-ordered implementation tasks for UC-04 Booking, VietQR Payment, Cancellation, Refund & History"
---

# Tasks: Booking Creation, VietQR Payment, Cancellation, Refund & History (UC-04)

**Input**: Design documents from `specs/004-uc04-booking-payment/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/uc04-booking-payment.md](contracts/uc04-booking-payment.md)

**Tests**: Pragmatic TDD required per `constitution.md` Principle V and `d:\DATN\AGENTS.md` (unit tests, mocked E2E, and live MySQL 3306 E2E retained and committed).

**Organization**: Tasks are grouped by user story (`US1`–`US4`) so each story is independently implementable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`US1`, `US2`, `US3`, `US4`) — omitted for Foundational and Polish phases

---

## Phase 1: Foundational Schema, Cache & Gateway Abstraction

**Purpose**: Core entity columns, migration, Tier-1 in-process hold cache, and `IPaymentGateway` abstraction required across `US1`–`US4`.

**⚠️ CRITICAL**: Complete this phase before implementing user story logic.

- [X] T001 [P] Update `TBBooking.holdExpiresAt` (`datetime`, nullable) and `idx_booking_status_hold_expires` index in `src/entities/booking.entity.ts` per `data-model.md` (`TBBooking.holdExpiresAt`, `TBBooking.note`, `TBBooking.totalAmount`)
- [X] T002 [P] Update `TBPayment.paidAt` (`datetime`, nullable) in `src/entities/payment.entity.ts` per `data-model.md` (`TBPayment.paidAt`)
- [X] T003 Create reversible TypeORM migration adding `tb_booking.holdExpiresAt` (backfilled `DATE_ADD(createdAt, INTERVAL 10 MINUTE)` for `CREATED`/`PENDING_PAYMENT`), `idx_booking_status_hold_expires`, and `tb_payment.paidAt` in `src/migrations/1797638400000-uc04-booking-hold-and-payment.ts` (depends on T001, T002)
- [X] T004 [P] Create `IPaymentGateway` interface and `PAYMENT_GATEWAY` injection token in `src/common/interfaces/payment-gateway.interface.ts`, implement `IPaymentGateway` in `src/services/payos.service.ts`, and export `PAYMENT_GATEWAY` in `src/modules/payOS.module.ts`
- [X] T005 [P] Create `HoldSlotCacheService` (in-process `600_000 ms` TTL hold reservation tracker with `ponytail:` Redis upgrade note) in `src/services/hold-slot-cache.service.ts` and register/export it in `src/modules/booking.module.ts`

**Checkpoint**: Schema, migration, `IPaymentGateway`, and `HoldSlotCacheService` ready.

---

## Phase 2: User Story 1 — Booking Creation, Hold-Slot & 10m Expiration (UC-04.1, P1) 🎯 MVP

**Goal**: Server-authoritative booking creation (`HOURLY`/`NIGHTLY`), anti-self-booking (`403`), active/unlocked + past-time checks, `10m` `holdExpiresAt`, Tier-1+Tier-2 concurrency control, and dedicated `BookingExpirationScheduler`.

**Independent Test**: Unit tests in `src/services/hold-slot-cache.service.spec.ts`, `src/services/booking-expiration.scheduler.spec.ts`, and `src/services/booking.service.spec.ts` verify pricing, anti-self-booking, past time rejection, Tier-1+Tier-2 locking, and 10m scheduler expiration.

### Tests for User Story 1

- [X] T006 [P] [US1] Add unit tests for `HoldSlotCacheService` (`reserve`, `release`, `getHeldRooms`, TTL expiry cleanup) in `src/services/hold-slot-cache.service.spec.ts`
- [X] T007 [P] [US1] Add unit tests for `BookingService.createBooking` (server `totalAmount`, anti-self-booking `403`, inactive/locked `404`, past time `400`, `< minHours` `400`, `holdExpiresAt = +10m`, Tier-1 pre-check rejection, post-commit `BOOKING_CREATED` publish) in `src/services/booking.service.spec.ts`
- [X] T008 [P] [US1] Add unit tests for `BookingExpirationScheduler` delegation and 10m expiration behavior in `src/services/booking-expiration.scheduler.spec.ts`

### Implementation for User Story 1

- [X] T009 [US1] Update `CreateBookingRequestDto` (optional `note` `@MaxLength(2000)`, optional ignored `totalAmount` `@IsOptional() @IsInt() @Min(0)`, verify inherited `note` on `ConfirmBookingRequestDto`) and `CreateBookingResponseDto` (`id`, `note`, `depositAmount`, `holdExpiresAt`) in `src/dtos/booking.dto.ts` per `data-model.md` (`TBBooking.note`, `TBBooking.totalAmount`, `TBBooking.holdExpiresAt`)
- [X] T010 [US1] Update `BookingRepository.restoreAvailabilities` (safe clamp `GREATEST(0, bookedCount - :rooms)`, optional `EntityManager`, no throw on missing rows) and `findExpiredBookings` (`holdExpiresAt <= now` or legacy null `createdAt < cutoff`) in `src/repositories/booking.repository.ts`
- [X] T011 [US1] Update `BookingService.createBooking` (`ownerId`/`isActive`/`isLocked` checks, past `startTime`/`startDate` and `< minHours` validation, server-side `totalAmount` & `depositAmount` per `data-model.md` `TBBooking.totalAmount`, `holdExpiresAt = +10m` per `data-model.md` `TBBooking.holdExpiresAt`, Tier-1 `HoldSlotCacheService` reserve/rollback on fail, post-commit `BOOKING_CREATED` publish) and `restoreBookingAvailabilities` (`EntityManager` support) in `src/services/booking.service.ts`
- [X] T012 [US1] Extract `BookingExpirationScheduler` (`@Cron(CronExpression.EVERY_MINUTE)`) in `src/services/booking-expiration.scheduler.ts`, register it in `src/modules/bookingProcess.module.ts`, and update `BookingProcessService.handleExpiredBookings` / `expireSingleBooking` (`10m` `holdExpiresAt` cutoff, `SKIP LOCKED`, release `HoldSlotCacheService`, safe `restoreBookingAvailabilities` inside tx) in `src/services/bookingProcess.service.ts`

**Checkpoint**: `UC-04.1` booking creation, Tier-1+Tier-2 hold-slot, and 10m expiration scheduler independently verified.

---

## Phase 3: User Story 2 — Online VietQR Deposit Checkout & Concurrent Idempotent Webhook (UC-04.2, P1)

**Goal**: Checkout enforces 10m `holdExpiresAt` before PayOS RPC, returns `paymentId`/`depositAmount`/`holdExpiresAt`, uses `IPaymentGateway`, handles 20 concurrent duplicate webhooks idempotently (`INSERT IGNORE`), records `TBPayment.paidAt`, and decouples `PaymentService`.

**Independent Test**: Unit tests in `src/services/bookingProcess.service.spec.ts` verify expired hold checkout rejection (`400`), `paymentId`/`holdExpiresAt` checkout response, concurrent duplicate webhook `200` idempotency, late payment reconciliation, and `paidAt` persistence.

### Tests for User Story 2

- [X] T013 [P] [US2] Add unit tests in `src/services/bookingProcess.service.spec.ts` covering `createCheckout` (expired hold `400` before gateway RPC, returned `paymentId`/`depositAmount`/`holdExpiresAt`) and `handleWebhook` (invalid signature `400`, atomic duplicate/concurrent `200`, `PAID` + `paidAt` + `payment.succeeded`, failure release, late success reconciliation)

### Implementation for User Story 2

- [X] T014 [P] [US2] Update `CheckoutPaymentResponseDto` in `src/dtos/payment/payment.dto.ts` and `src/dtos/booking-process.dto.ts` to expose `paymentId`, `depositAmount`, and `holdExpiresAt` per `contracts/uc04-booking-payment.md`, and verify `CheckoutPaymentRequestDto.note` (`@MaxLength(2000)`) per `data-model.md` (`TBBooking.note`)
- [X] T015 [P] [US2] Update `PaymentRepository` (atomic `tryInsertWebhookEvent` via `INSERT IGNORE` on `TBPayosWebhookEvent.payosEventKey` per `data-model.md` returning `boolean` + `EntityManager` support, `TBPayment.paidAt` update on `PAID` per `data-model.md`) and clean up unused `PayOSService` in `src/repositories/payment.repository.ts` and `src/services/payment.service.ts`
- [X] T016 [US2] Update `BookingProcessService` (`@Inject(PAYMENT_GATEWAY)`, check `TBBooking.holdExpiresAt` before PayOS RPC in `prepareCheckoutData`, return `paymentId`/`depositAmount`/`holdExpiresAt` in `createCheckout`, use atomic `tryInsertWebhookEvent` on `TBPayosWebhookEvent.payosEventKey` + `TBPayment.paidAt` per `data-model.md` + release `HoldSlotCacheService` after commit on `CONFIRMED` and on `FAILED` in `processWebhookTransaction`) in `src/services/bookingProcess.service.ts`

**Checkpoint**: `UC-04.2` checkout hold validation, `IPaymentGateway` boundary, and concurrent webhook idempotency independently verified.

---

## Phase 4: User Story 3 — Cancellation & Deposit-Based Refund Policy (UC-04.3 & UC-04.4, P2)

**Goal**: Accurate refund lead-time from `startTime` (or `14:00` GMT+7), `100%`/`50%`/`0%` calculated on paid 15% `payment.amount`, bank details + `TBRefundRequest` omitted and `TBPayment.status = PAID` preserved when `< 24h` (`0%`), and `COMPLETED` cancellation blocked.

**Independent Test**: Unit tests in `src/utils/refund.util.spec.ts` and `src/services/bookingProcess.service.spec.ts` verify exact timestamp tiers for `HOURLY`/`NIGHTLY`, deposit-based refund amounts, `< 24h` `0%` without bank fields (`PAID`, `refundRequestId = null`), and `COMPLETED` rejection (`400`).

### Tests for User Story 3

- [X] T017 [P] [US3] Add unit tests for `calculateRefundPercentage` (both `HOURLY` `startTime` and `NIGHTLY` `14:00` GMT+7 across `72h+`, `24h–72h`, `23h50m < 24h`) in `src/utils/refund.util.spec.ts`
- [X] T018 [P] [US3] Add unit tests for `cancelBooking` (unpaid cancel + PayOS link cancel, `>= 72h` 100% of deposit, `24–72h` 50% of deposit, `< 24h` 0% without bank fields keeping `PaymentStatus.PAID` and `refundRequestId = null`, `COMPLETED` blocked `400`) in `src/services/bookingProcess.service.spec.ts`

### Implementation for User Story 3

- [X] T019 [P] [US3] Update `calculateRefundPercentage(bookingStartDate, bookingStartTime?)` in `src/utils/refund.util.ts` to compute exact floating hours against `bookingStartTime` (when present) or `14:00` GMT+7 (`07:00 UTC`) on `bookingStartDate`
- [X] T020 [P] [US3] Update `BookingService.validateBookingCanBeCancelled` in `src/services/booking.service.ts` to reject `CANCELLED` and `COMPLETED` (any status not in `[CREATED, PENDING_PAYMENT, CONFIRMED]`)
- [X] T021 [US3] Update `BookingProcessService.cancelLocked` in `src/services/bookingProcess.service.ts` to base refund on `payment.amount` (`TBRefundRequest.totalAmount` per `data-model.md`), validate bank details and persist `TBRefundRequest` only when `refundPercentage > 0`, preserve `PaymentStatus.PAID` when `isPaid && refundPercentage === 0`, release `HoldSlotCacheService`, and pass `EntityManager` to `restoreBookingAvailabilities`

**Checkpoint**: `UC-04.3` and `UC-04.4` cancellation & deposit-based refund tiers independently verified.

---

## Phase 5: User Story 4 — Booking History Filtering, Summary & Payment/Refund Join (UC-04.5, P3)

**Goal**: Fix `GET /booking/me` filtering for `status=0` (`CREATED`) and `status=1` (`PENDING_PAYMENT`), include all statuses in `summary.allCount` + `pendingCount`, and return `holdExpiresAt`, latest payment status/amount, and refund status/amount on every booking item.

**Independent Test**: Unit tests in `src/repositories/booking.repository.spec.ts` and `src/services/booking.service.spec.ts` verify `status=0`/`status=1` SQL filters, `summary.allCount`/`pendingCount`, and mapped payment/refund DTO fields.

### Tests for User Story 4

- [X] T022 [P] [US4] Add unit tests in `src/repositories/booking.repository.spec.ts` and `src/services/booking.service.spec.ts` verifying `getUserBookings` handles `status=0`, `status=1`, `summary.allCount`/`pendingCount`, and joined `holdExpiresAt`/`paymentStatus`/`depositAmount`/`paidAt`/`refundStatus`/`refundAmount`

### Implementation for User Story 4

- [X] T023 [P] [US4] Update `RawBookingData`, `UserBookingItemDto`, and `GetUserBookingsSummaryDto` in `src/dtos/booking.dto.ts` with `holdExpiresAt`, `paymentStatus`, `depositAmount`, `paidAt`, `refundStatus`, `refundAmount`, and `pendingCount`
- [X] T024 [US4] Update `BookingRepository.getUserBookings` in `src/repositories/booking.repository.ts` to fix falsy `status` checks (`status !== undefined && status !== null`), compute `allCount` + `pendingCount`, and join latest `tb_payment` + `tb_refund_request`, and map the fields in `BookingService.getUserBookings` in `src/services/booking.service.ts`

**Checkpoint**: `UC-04.5` history filtering, summary counts, and payment/refund details independently verified.

---

## Phase 6: E2E Suites, OpenAPI, Verification & Handoff

**Purpose**: End-to-end verification (mocked + live MySQL 3306 + migrations), Swagger docs, full lint/build/test pass, and audit/task updates.

- [X] T025 [P] Update Swagger/OpenAPI `@ApiOperation`/`@ApiResponse`/`@ApiProperty` decorators on `src/controllers/booking.controller.ts`, `src/controllers/bookingProcess.controller.ts`, `src/dtos/booking.dto.ts`, and `src/dtos/payment/payment.dto.ts`
- [X] T026 [P] Create mocked HTTP+SSE E2E test suite covering `UC-04.1`–`UC-04.5` contracts and verifying absence of raw JWT token logging on `/transactions/stream` in `test/uc04-booking-payment.e2e-spec.ts`
- [X] T027 Create live MySQL 3306 + migrations E2E test suite (`LIVE_E2E=1`) covering migration up/down/re-up, concurrent booking zero-overbooking, 10m hold expiration, 20 concurrent identical PayOS webhooks, SSE stream, 100%/50%/0% deposit refunds, and `GET /booking/me?status=0/1` in `test/uc04-live-db.e2e-spec.ts`
- [X] T028 Run `npx eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0`, `npm run build`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, and `LIVE_E2E=1` `test/uc04-live-db.e2e-spec.ts`
- [X] T029 Complete Independent Spec Review (`0` blockers) and `checklists/security-payment.md` sign-off, then update `docs/usecase-audit.md` and `docs/task.md` (`UC-04` `[PASS]`, `NEXT -> UC-05`) (depends on T028)

---

## Dependencies & Execution Order

- **Phase 1 (Foundational)**: `T001`–`T005` block all user stories (`T003` depends on `T001`, `T002`).
- **Phase 2 (`US1`, P1 — MVP)**: Depends on Phase 1 (`T001`, `T003`, `T005`).
- **Phase 3 (`US2`, P1)**: Depends on Phase 1 (`T002`–`T005`) and `US1` (`T010`, `T011`, `T012`).
- **Phase 4 (`US3`, P2)**: Depends on Phase 1 (`T005`) and `US1`/`US2` (`T010`, `T012`).
- **Phase 5 (`US4`, P3)**: Depends on Phase 1 (`T001`, `T002`, `T003`). Can run in parallel with `US3` once Phase 1–2 DTOs settle.
- **Phase 6 (Polish & E2E)**: Depends on `US1`–`US4`.

## Parallel Execution Examples

- Phase 1: `T001`, `T002`, `T004`, `T005` can run in parallel, followed by `T003`.
- Phase 2 (`US1`): `T006`, `T007`, `T008` tests can be authored in parallel before `T009`–`T012`.
- Phase 4 (`US3`): `T017`, `T018` tests and `T019`, `T020` helpers can run in parallel before `T021`.

## Implementation Strategy

1. **MVP (`US1` + `US2`)**: Land schema migration, `HoldSlotCacheService`, `IPaymentGateway`, server-priced `UC-04.1` creation + `10m` scheduler, and `UC-04.2` hold-checked checkout + concurrent idempotent webhook.
2. **Incremental (`US3` -> `US4`)**: Fix deposit-based refund tiers & `0%` paid cancel semantics, then fix `GET /booking/me` filtering/summary/joins.
3. **Full Verification**: Run mocked E2E + live MySQL 3306 E2E + `eslint` + `build` before independent review.

## Phase 7: Convergence

- [X] T030 CRITICAL Route booking-process payment lookups and updates through PaymentService and PaymentRepository per Constitution I (contradicts)
- [X] T031 Recheck the hold before gateway work and close a link that finishes creation after cancellation or expiry per FR-004 and FR-006 (partial)

## Phase 8: Independent review remediation

- [X] T032 Keep the server-quoted deposit stable through the hold, with a legacy fallback (FR-001/FR-004).
- [X] T033 Reuse a single payable attempt and persisted gateway response across repeat checkouts (FR-004/FR-005).
- [X] T034 Keep unclosed links on terminal payments retryable without a database transaction across gateway calls (FR-006/Constitution II).
- [X] T035 Send valid PayOS redirect URLs and supported checkout metadata (FR-004).
- [X] T036 Read location eligibility and capacity under lock before pricing and inventory checks (Constitution II/SC-002).
- [X] T037 Recover a missing PayOS checkout response by replacing the order only after verified gateway closure (FR-004/FR-005).
