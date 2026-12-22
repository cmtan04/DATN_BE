# Implementation Plan: Account Management & Authentication (UC-01)

**Branch**: `001-uc01-account-management` | **Date**: 2026-12-16 | **Spec**: [spec.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/spec.md)

**Input**: Feature specification from `/specs/001-uc01-account-management/spec.md`

## Summary

Complete and harden all 7 Account Management use cases (`UC-01.1` – `UC-01.7`) on `be-datn` (`NestJS 11`, `TypeORM`, `MySQL 8.0`): enforce JWT `aud` (`'client'` vs `'cms'`) audience isolation across sign-in, refresh, and guards; make logout idempotent and enforce `tb_token_blacklist` + ownership on SSE streams; wire purpose-bound 6-digit OTP verification (`REG`, `RESET`, `OWN`) into sign-up, password reset, and dual-entry Owner applications (`tb_owner_application`); enforce password strength and profile validation (`fullName`, `phoneNumber`, `avatarUrl`); and deliver full Jest unit + Supertest HTTP/SSE E2E verification for every `UC-01` scenario.

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js (NestJS 11)
**Primary Dependencies**: `@nestjs/common`, `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt`, `class-validator`, `class-transformer`, `typeorm`, `typeorm-transactional`, `nodemailer`, `@nestjs/schedule`
**Storage**: MySQL 8.0 (InnoDB, `hosting_db`, TypeORM migrations)
**Testing**: Jest 30 + `@nestjs/testing` + Supertest (`*.spec.ts` unit tests and `test/uc01-account.e2e-spec.ts` HTTP/SSE E2E suite) — *note: requires user approval to add `test` and `test:e2e` scripts to protected `package.json`*
**Target Platform**: Linux/Windows Node.js server
**Project Type**: Backend REST & SSE web service (`be-datn`)
**Performance Goals**: Auth/profile/OTP responses < 500 ms (`NFR-02`), zero leaked secrets in logs (`NFR-03`)
**Constraints**: Backward-compatible `audience` default `'client'` when omitted (`Q-01`), both logged-in upgrade & direct visitor Owner registration (`Q-02`), no profile `bio` field (`Q-03`), no destructive `synchronize` reliance in prod
**Scale/Scope**: 7 Use Cases (`UC-01.1`–`UC-01.7`), 14 REST/SSE endpoints, 5 entities (`TBUserDefault`, `TBUserProfile`, `TBOTP`, `TBTokenBlacklist`, `TBOwnerApplication`)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Modular Layered Architecture & DI Boundaries**: **PASS** — Unidirectional `controllers -> services -> repositories -> entities`; shared `StreamAuthService` lives in `src/common/jwt/` and Admin notification for Owner applications (`UC-01.7`) dispatches via `EventEmitter2` (`owner-application.submitted`) consumed by `NotificationService` (`@OnEvent`), keeping `AuthModule`/`UserModule` decoupled from `NotificationModule`.
- **II. Transactional Integrity & Zero-Overbooking Concurrency**: **PASS** — Multi-table registration (`TBUserProfile` + `TBUserDefault` + `TBOwnerApplication`) runs atomically inside `@Transactional()`/`createUser` without holding DB locks across external SMTP network calls (mail dispatch stays asynchronous outside transaction commit).
- **III. Security, Unified Account & Audience Isolation**: **PASS** — Directly implements Dual-Token JWT with `jti` + RFC 7519 `aud` (`'client'` vs `'cms'`), idempotent `tb_token_blacklist`, SSE revocation + IDOR fixes, `REG`/`RESET`/`OWN` 6-digit OTPs, bcrypt hashing, and removes raw JWT `console.log`.
- **IV. Schema Discipline & API Contract Consistency**: **PASS** — Adds `TBOwnerApplication` (`tb_owner_application`) and `TBOTP` (`purpose`, `isUsed`) via a TypeORM migration in `src/migrations/`, aligning with Tuần 5 3NF ERD #2 and #4, and documents Swagger/OpenAPI contracts.
- **V. Pragmatic Verification & Simplicity**: **PASS** — Reuses existing NestJS/Passport/class-validator primitives, avoids new npm dependencies, adds targeted Jest unit + Supertest E2E coverage, and gates completion on `npm test`, `npm run test:e2e`, `npm run lint`, and `npm run build`.

*(Post-Phase 1 Design Re-check: **PASS** — Zero constitution violations; `package.json` script addition flagged for explicit user approval.)*

## Project Structure

### Documentation (this feature)

```text
specs/001-uc01-account-management/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── uc01-auth-user-otp.md
├── checklists/
│   ├── requirements.md
│   └── security-api.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── assets/enum/
│   └── user.enum.ts                      # Add OtpPurpose, OwnerApplicationStatus
├── common/
│   ├── decorators/
│   │   └── audience.decorator.ts         # NEW: @Audience('client' | 'cms')
│   ├── guards/
│   │   ├── role.guard.ts                 # Enforce role + audience isolation
│   │   └── role.guard.spec.ts            # NEW: unit tests
│   └── jwt/
│       ├── jwt.strategy.ts               # Expose aud on req.user; blacklist check
│       ├── jwt.strategy.spec.ts          # NEW: unit tests
│       ├── stream-auth.service.ts        # NEW: shared SSE JWT + blacklist + status verifier
│       └── stream-auth.service.spec.ts   # NEW: unit tests
├── controllers/
│   ├── auth.controller.ts                # @Public() logout, verify-email, owner-register
│   ├── OTP.controller.ts                 # Pass purpose in sendOtp/verifyOtp
│   ├── user.controller.ts                # Enable POST /users/me/owner-request
│   ├── notification.controller.ts        # Use StreamAuthService for SSE
│   ├── bookingProcess.controller.ts      # Use StreamAuthService + payment ownership + remove token log
│   ├── admin/                            # Mark @Audience('cms')
│   ├── owner/                            # Mark @Audience('cms')
│   └── location-review.controller.ts     # Mark replyReview & updateVisibility @Audience('cms')
├── dtos/
│   ├── jwt.dto.ts                        # Add aud: 'client' | 'cms'
│   ├── OTP.dto.ts                        # Add purpose
│   ├── auth/
│   │   ├── signIn.dto.ts                 # Add optional audience
│   │   ├── signUp.dto.ts                 # Add password strength validation
│   │   ├── changePassword.dto.ts         # Add password strength + optional confirmPassword match
│   │   ├── forgotPassword.dto.ts         # Add password strength validation
│   │   ├── verifyEmail.dto.ts            # NEW: { email, otp }
│   │   └── ownerRegister.dto.ts          # NEW: direct visitor owner registration DTO
│   └── user/
│       ├── user.dto.ts                   # Extend UpdateCurrentUserRequestDto (avatarUrl, phone regex)
│       └── ownerRequest.dto.ts           # NEW: logged-in customer owner request DTO
├── entities/
│   ├── otp.entity.ts                     # Add purpose, isUsed
│   └── user/
│       ├── user_default.entity.ts        # Clean PK metadata alignment
│       └── owner_application.entity.ts   # NEW: tb_owner_application
├── migrations/
│   └── 1786000000000-Uc01OtpAndOwnerApplication.ts  # NEW: schema migration
├── repositories/
│   ├── otp.repository.ts                 # Purpose-aware queries + markUsed
│   ├── owner-application.repository.ts   # NEW: tb_owner_application persistence
│   ├── auth.repository.ts                # Mark email verified, create owner app
│   └── payment.repository.ts             # Lookup payment userId for SSE ownership check
├── services/
│   ├── auth.service.ts (+ .spec.ts)      # Emit owner-application.submitted & session.revoked
│   ├── notification.service.ts           # Listen @OnEvent('owner-application.submitted')
│   ├── OTP.service.ts (+ .spec.ts)
│   └── user.service.ts (+ .spec.ts)      # Emit owner-application.submitted
├── modules/
│   ├── auth.module.ts                    # Export StreamAuthService, register TBOwnerApplication
│   ├── user.module.ts                    # Register TBOwnerApplication + OwnerApplicationRepository
│   ├── notification.module.ts            # Import AuthModule for StreamAuthService + UserModule/Repository for admin lookup
│   └── bookingProcess.module.ts          # Import AuthModule for StreamAuthService
└── data-source.ts                        # Register TBOwnerApplication

test/
├── jest-e2e.json                         # NEW: E2E Jest config
└── uc01-account.e2e-spec.ts              # NEW: Supertest HTTP + SSE E2E suite for UC-01.1..UC-01.7
```

**Structure Decision**: Single NestJS backend modular layout (`be-datn/src` + `be-datn/test`), extending existing `AuthModule`, `OtpModule`, `UserModule`, and `common/` without introducing extra packages or violating module layering.

## Complexity Tracking

No constitution violations; no extra complexity exemptions needed.
