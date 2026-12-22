# Implementation Plan: Booking Creation, VietQR Payment, Cancellation, Refund & History (UC-04)

**Branch**: `004-uc04-booking-payment` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-uc04-booking-payment/spec.md`

## Summary

Harden and complete all 5 backend use cases of **UC-04 (`UC-04.1`–`UC-04.5`)** in `be-datn`: server-side booking pricing, anti-self-booking (`403`), active/unlocked location + past-time checks, 10-minute `holdExpiresAt` backed by an in-process `HoldSlotCacheService` (`TTL = 600s`) + Tier-2 MySQL pessimistic lock + dedicated `BookingExpirationScheduler` (`FOR UPDATE SKIP LOCKED`), `IPaymentGateway` abstraction (`BE-21`), checkout 10m hold-expiry enforcement, concurrent-safe idempotent PayOS webhooks (`INSERT IGNORE` + `paidAt`), exact check-in timestamp refund tiers (`100%`/`50%`/`0%` on 15% `payment.amount`, keeping `PAID` and omitting bank details/`TBRefundRequest` on `0%`), and complete `GET /booking/me` filtering/counts/joins (`status=0/1`, `paymentStatus`, `refundStatus`).

## Technical Context

**Language/Version**: TypeScript 5.7 on Node.js / NestJS 11
**Primary Dependencies**: TypeORM 0.3, `typeorm-transactional`, `@nestjs/event-emitter`, `@nestjs/schedule`, `@payos/node`, `class-validator`, `@nestjs/swagger`
**Storage**: MySQL 8.0 (InnoDB) + versioned TypeORM migrations + in-process `HoldSlotCacheService` (`TTL = 600s`)
**Testing**: Jest 30 (`ts-jest`), Supertest (`test/jest-e2e.json`, mocked + `LIVE_E2E=1` MySQL 3306)
**Target Platform**: Linux/Windows Node.js REST & SSE API Server
**Project Type**: Backend REST/SSE API (`be-datn`)
**Performance Goals**: Fast Tier-1 hold pre-check (`< 5 ms`), zero overbooking under concurrent slot requests, `0` HTTP `400` failures under 20 concurrent duplicate PayOS webhooks
**Constraints**: Zero new npm dependencies (`package.json` untouched), strict isolation of DB `@Transactional()` from external PayOS/SMTP/FCM RPCs, `eslint --max-warnings=0`, `tsc`/`nest build` clean
**Scale/Scope**: 1 TypeORM migration, 2 entity updates, 2 new services/interfaces (`HoldSlotCacheService`, `IPaymentGateway`, `BookingExpirationScheduler`), 6 existing service/repo/controller/DTO updates, unit + mocked E2E + live MySQL E2E suites

## Constitution Check

*GATE: Checked pre-design and post-design against `.specify/memory/constitution.md` (`v1.0.0`).*

- **I. Modular Layered Architecture & DI Boundaries**: **PASS** — `BookingProcessService` orchestrates `BookingService`, `PaymentService`, `HoldSlotCacheService`, and `@Inject(PAYMENT_GATEWAY) IPaymentGateway`; `PayOSService` implements `IPaymentGateway`; `PaymentService` drops unused `PayOSService` coupling and handles `MailService` strictly in `@OnEvent('payment.succeeded')`; `BookingExpirationScheduler` isolates `@Cron` scheduling from `BookingProcessService`.
- **II. Transactional Integrity & Zero-Overbooking Concurrency**: **PASS** — Tier-1 `HoldSlotCacheService` (`TTL = 600s`) + Tier-2 MySQL `INSERT IGNORE` + `SELECT ... FOR UPDATE` + Sweep-Line; DB `@Transactional()` closes before `IPaymentGateway.createPaymentLink` and `cancelPaymentLink`; webhook idempotency uses atomic `INSERT IGNORE` on `IDX_tb_payos_webhook_event_key`; `BookingExpirationScheduler` runs via `lockBooking(id, true)` (`SKIP LOCKED`) in isolated transactions per booking.
- **III. Security, Unified Account & Audience Isolation**: **PASS** — Enforces `location.ownerId !== userId` (`403`), server-side `totalAmount` calculation, `aud = "client"` & ownership check on `/transactions/stream`, PayOS HMAC-SHA256 verification, and no raw token logging.
- **IV. Schema Discipline & API Contract Consistency**: **PASS** — Delivered via reversible TypeORM migration `1797638400000-uc04-booking-hold-and-payment.ts` (adds `tb_booking.holdExpiresAt`, `idx_booking_status_hold_expires`, `tb_payment.paidAt`); Swagger/OpenAPI DTO decorators updated accurately.
- **V. Pragmatic Verification & Simplicity**: **PASS** — Reuses `resolveBookingWindow`, `PaymentPricingService`, `NotificationWriter`, `StreamAuthService`; adds zero dependencies; verified by Jest unit tests, mocked E2E, and live MySQL 3306 E2E + `npm run build` + `eslint --max-warnings=0`.

## Project Structure

### Documentation (this feature)

```text
specs/004-uc04-booking-payment/
├── spec.md                              # Clarified UC-04 specification & Decision log
├── plan.md                              # This implementation plan
├── research.md                          # Clarified Q-01..Q-03 & BE-04..BE-21 decisions
├── data-model.md                        # Schema migration & state transitions
├── quickstart.md                        # Verification commands
├── contracts/
│   └── uc04-booking-payment.md          # REST & SSE API contracts
├── checklists/
│   ├── requirements.md                  # Spec quality checklist (16/16)
│   └── security-payment.md              # Security, concurrency & payment checklist
└── tasks.md                             # Dependency-ordered task list
```

### Source Code (repository root)

```text
src/
├── common/interfaces/
│   └── payment-gateway.interface.ts     # NEW: IPaymentGateway + PAYMENT_GATEWAY token (BE-21)
├── dtos/
│   ├── booking.dto.ts                   # UPDATE: note, holdExpiresAt, depositAmount, payment/refund fields
│   ├── booking-process.dto.ts           # UPDATE: re-export CheckoutPaymentResponseDto (+paymentId, depositAmount, holdExpiresAt)
│   └── payment/payment.dto.ts           # UPDATE: CheckoutPaymentResponseDto (+paymentId, depositAmount, holdExpiresAt)
├── entities/
│   ├── booking.entity.ts                # UPDATE: holdExpiresAt column & index
│   └── payment.entity.ts                # UPDATE: paidAt column
├── migrations/
│   └── 1797638400000-uc04-booking-hold-and-payment.ts  # NEW: reversible UC-04 schema migration
├── modules/
│   ├── booking.module.ts                # UPDATE: register HoldSlotCacheService
│   ├── bookingProcess.module.ts         # UPDATE: register BookingExpirationScheduler
│   └── payOS.module.ts                  # UPDATE: export PAYMENT_GATEWAY provider
├── repositories/
│   ├── booking.repository.ts            # UPDATE: safe restoreAvailabilities, status=0/1, summary, payment/refund joins
│   └── payment.repository.ts            # UPDATE: atomic INSERT IGNORE webhook event, paidAt
├── services/
│   ├── booking-expiration.scheduler.ts  # NEW: @Cron scheduler delegating to BookingProcessService
│   ├── booking.service.ts               # UPDATE: anti-self-booking, active/lock, past time, server totalAmount, holdExpiresAt
│   ├── bookingProcess.service.ts        # UPDATE: hold expiry check, IPaymentGateway, concurrent webhook, deposit refund
│   ├── hold-slot-cache.service.ts       # NEW: in-process 600s TTL hold cache (ponytail: ceiling documented)
│   ├── payment.service.ts               # UPDATE: remove unused PayOSService, paidAt support
│   └── payos.service.ts                 # UPDATE: implements IPaymentGateway
└── utils/
    └── refund.util.ts                   # UPDATE: exact check-in timestamp (HOURLY startTime / NIGHTLY 14:00 GMT+7)

test/
├── uc04-booking-payment.e2e-spec.ts     # NEW: Mocked E2E for UC-04.1..UC-04.5
└── uc04-live-db.e2e-spec.ts             # NEW: Live MySQL 3306 + migrations + concurrency/20-webhook E2E
```

**Structure Decision**: Follows existing `be-datn` layered module architecture (`controllers -> services -> repositories -> entities`) with zero new runtime dependencies and isolated migration/test coverage.

## Complexity Tracking

No Constitution violations requiring exceptions (`Q-02 = A` avoids adding Redis infrastructure while keeping Tier-2 MySQL pessimistic lock authoritative; single `ponytail:` ceiling note added in `HoldSlotCacheService`).
