# StayHub Backend API (be-datn) Constitution

## Core Principles

### I. Modular Layered Architecture & DI Boundaries

All backend code MUST follow unidirectional dependencies: `controllers -> services -> repositories -> entities`. Multi-step booking and payment orchestration MUST reside in `BookingProcessService` rather than coupling `BookingService` and `PaymentService` directly. External payment gateways MUST be abstracted behind `IPaymentGateway` (`PayOSService` implementation), money transfers out MUST be abstracted behind `IPayoutGateway` (`PayosPayoutService` implementation), and side-effect notifications or emails MUST be dispatched asynchronously via `EventEmitter2` domain events so core business services stay decoupled and testable. Services whose work is row locking and state transitions (`PayoutService`, `BankTransferService`) MAY use the TypeORM manager directly instead of a repository class.

### II. Transactional Integrity & Zero-Overbooking Concurrency

All slot reservations for `HOURLY`, `NIGHTLY`, and package bookings MUST enforce DB-first pessimistic row locking (`INSERT IGNORE` + `SELECT ... FOR UPDATE` ordered deterministically by date) paired with Sweep-Line peak concurrency calculation on shared room inventory to guarantee zero overbooking. Database `@Transactional` boundaries MUST be strictly isolated from external RPC calls (PayOS, Cloudinary, SMTP) to prevent connection pool exhaustion. PayOS webhooks MUST verify HMAC-SHA256 signatures and enforce idempotency via `UNIQUE(payosEventKey)` on `tb_payos_webhook_event`. Scheduled TTL expiration recovery (`BookingExpirationScheduler`) MUST use distributed/row-skip locking and process each expired booking in an isolated transaction.

### III. Security, Unified Account & Audience Isolation

Authentication MUST issue Dual-Token JWTs carrying unique `jti` and RFC 7519 `aud` (`"client"` vs `"cms"`), enforce logout revocation via `tb_token_blacklist`, and validate both role (`Admin = 0`, `Owner = 1`, `Customer = 2`) and audience scope on protected routes. Business logic MUST enforce anti-self-booking and anti-self-review (`location.ownerId !== user.id`), issue cryptographically signed QR tickets verified server-side at check-in, validate all inputs with `class-validator` DTOs, hash passwords with `bcrypt`, enforce 6-digit 5-minute OTPs, and prohibit hardcoded secrets.

### IV. Schema Discipline & API Contract Consistency

Persistent data MUST conform to the 3NF 27-table MySQL 8.0 (`hosting_db`) design, which includes `tb_owner_bank_account` and `tb_owner_payout` for sharing cancellation fees with owners, `tb_bank_transfer` for automatic transfers approved by an administrator, `tb_location_question` for public questions to the owner of a location, `tb_location_unlock_request` for owners asking an administrator to unlock a location, and `tb_account_unlock_request` for blocked users asking an administrator to unlock their account. Schema changes MUST be delivered through versioned TypeORM migrations—destructive `synchronize` MUST NEVER run in production. Core business entities MUST preserve audit and soft-delete columns (`createdAt`, `updatedAt`, `deletedAt`). REST and SSE endpoints MUST maintain accurate OpenAPI/Swagger 3.0 documentation at `/api` and return consistent HTTP semantics (`200`/`201`/`400`/`401`/`403`/`404`).

### V. Pragmatic Verification & Simplicity

Changes MUST follow YAGNI and reuse existing NestJS guards, decorators, repositories, and utilities before introducing new abstractions or dependencies. Non-trivial booking concurrency, webhook idempotency, auth audience guards, and refund policy rules MUST have targeted automated tests (`jest`), and `npm run build` plus `npm run lint` MUST pass before work is considered complete.

## Technical Constraints & Architecture

- **Runtime & Framework**: NestJS 11, TypeScript 5.7, TypeORM 0.3, `typeorm-transactional`, MySQL 8.0 (InnoDB).
- **Integrations**: `@payos/node` (VietQR & HMAC-SHA256 webhook; separate payout channel with optional `PAYOS_PAYOUT_*` keys), Cloudinary CDN, Nodemailer SMTP, `@nestjs/event-emitter`, `@nestjs/schedule`, Firebase Admin (FCM push).
- **Testing & Quality**: Jest 30, Supertest, ESLint 9, Prettier 3, Swagger/OpenAPI 3.0.

## Development Workflow & Quality Gates

- All new features MUST follow the repository's `.agents/rules/speckit_flow_routing.md` and store Spec Kit artifacts in `specs/<###-feature-name>/` and long-term analysis in `docs/`.
- Work MUST occur on isolated feature branches; direct commits to `main`, `master`, `dev`, or `develop` and unapproved `git push` commands are prohibited.
- Schema migrations MUST be reviewed before execution; temporary test files created solely for ad-hoc verification MUST be cleaned up prior to commit.

## Governance

This constitution supersedes ad-hoc practices within `be-datn`. Amendments require updating `.specify/memory/constitution.md` with semantic versioning (`MAJOR` for incompatible principle removals/redefinitions, `MINOR` for new principles/sections, `PATCH` for clarifications), updating the `Last Amended` date, and reviewing affected Spec Kit plans/tasks for compliance.

**Version**: 1.5.0 | **Ratified**: 2026-12-16 | **Last Amended**: 2026-12-24
