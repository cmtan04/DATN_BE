---

description: "Actionable dependency-ordered tasks for Account Management & Authentication (UC-01)"
---

# Tasks: Account Management & Authentication (UC-01)

**Input**: Design documents from `/specs/001-uc01-account-management/`
**Prerequisites**: [plan.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/plan.md), [spec.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/spec.md), [research.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/research.md), [data-model.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/data-model.md), [uc01-auth-user-otp.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/contracts/uc01-auth-user-otp.md)

**Tests**: Automated internal unit tests (`*.spec.ts`) and Supertest HTTP/SSE end-to-end tests (`test/uc01-account.e2e-spec.ts`) are REQUIRED by `FR-011`, `SC-006`, and project-level test retention rules.

**Organization**: Tasks are grouped by user story (`US1`–`US7`, mapped to `UC-01.1`–`UC-01.7`) so each story can be implemented and tested independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no incomplete dependencies)
- **[Story]**: User story label (`[US1]`–`[US7]`, omitted in Setup, Foundational, and Polish phases)
- Every task specifies exact file path(s); implementing tasks cite `data-model.md` for all constrained `Entity.field` definitions.

---

## Phase 1: Setup (Test Runner & E2E Harness)

**Purpose**: Enable Jest unit and Supertest E2E test execution (`package.json` edit requires explicit user approval at GATE 2).

- [X] T001 Add `"test": "jest"` and `"test:e2e": "jest --config ./test/jest-e2e.json"` scripts in `package.json` (after user approval of protected file)
- [X] T002 [P] Create Jest E2E configuration mapping path aliases in `test/jest-e2e.json`
- [X] T003 [P] Create reusable Supertest + in-memory repository test harness scaffold in `test/uc01-account.e2e-spec.ts`

---

## Phase 2: Foundational (Shared Entities, Enums, Guards & Migration)

**Purpose**: Shared data-model updates, audience decorator, and stream authentication infrastructure required by multiple UC-01 stories.

**⚠️ CRITICAL**: Complete Phase 2 before starting User Story phases.

- [X] T004 [P] Add `OtpPurpose` (`REG`, `RESET`, `OWN`) and `OwnerApplicationStatus` (`PENDING`, `APPROVED`, `REJECTED`) enums in `src/assets/enum/user.enum.ts`
- [X] T005 [P] Extend `TBOTP` entity with `TBOTP.id`, `TBOTP.purpose`, `TBOTP.isUsed`, `TBOTP.email`, `TBOTP.otp`, `TBOTP.expiresAt`, `TBOTP.resetToken`, and `TBOTP.tokenExpiresAt` per `data-model.md` in `src/entities/otp.entity.ts`
- [X] T006 [P] Create `TBOwnerApplication` entity (`TBOwnerApplication.id`, `TBOwnerApplication.userId`, `TBOwnerApplication.businessName`, `TBOwnerApplication.businessAddress`, `TBOwnerApplication.identityDocUrl`, `TBOwnerApplication.description`, `TBOwnerApplication.status`, `TBOwnerApplication.rejectReason`, `TBOwnerApplication.reviewedBy`, `TBOwnerApplication.reviewedAt`) per `data-model.md` in `src/entities/user/owner_application.entity.ts`
- [X] T007 [P] Remove erroneous `@PrimaryColumn` on `TBUserDefault.userProfileId` and align `TBUserDefault` field definitions (`TBUserDefault.id`, `TBUserDefault.email`, `TBUserDefault.password`, `TBUserDefault.userRole`, `TBUserDefault.status`, `TBUserDefault.isEmailVerified`, `TBUserDefault.isApplyingForOwner`, `TBUserDefault.ownerRequestStatus`) per `data-model.md` in `src/entities/user/user_default.entity.ts`
- [X] T008 Register `TBOwnerApplication` in `src/data-source.ts` and add TypeORM migration `src/migrations/1786000000000-Uc01OtpAndOwnerApplication.ts` (depends on T005, T006, T007)
- [X] T009 [P] Add `aud: 'client' | 'cms'` to `JwtPayload` in `src/dtos/jwt.dto.ts` and `aud` to `UserDecoratorDtoResponse` in `src/dtos/user/user.dto.ts`
- [X] T010 [P] Create `@Audience(...audiences)` metadata decorator (`AUDIENCE_KEY`) in `src/common/decorators/audience.decorator.ts`
- [X] T011 Update `JwtStrategy.validate` in `src/common/jwt/jwt.strategy.ts` (validating `TBTokenBlacklist.jti`, `TBUserDefault.status`, `TBUserDefault.isEmailVerified` per `data-model.md` and exposing `aud`) and `RolesGuard.canActivate` in `src/common/guards/role.guard.ts` to enforce `@Audience` isolation (depends on T009, T010)
- [X] T012 Create `StreamAuthService` verifying JWT signature, `TBTokenBlacklist.jti`, `TBUserDefault.status`, `TBUserDefault.isEmailVerified`, and `aud` per `data-model.md` (with `session.revoked` close signal) in `src/common/jwt/stream-auth.service.ts` and export it from `src/modules/auth.module.ts` (depends on T009, T011)

**Checkpoint**: Shared schema, migration, JWT audience infrastructure, and SSE stream verifier ready.

---

## Phase 3: User Story 1 - Platform-Isolated Sign-In & Session Renewal (`UC-01.1`) (Priority: P1) 🎯 MVP

**Goal**: Enforce `'client'` vs `'cms'` audience isolation on sign-in, refresh, and CMS/client routes while preserving backward compatibility when `audience` is omitted (`Q-01`).

**Independent Test**: Run `auth.service.spec.ts`, `jwt.strategy.spec.ts`, `role.guard.spec.ts`, and `UC-01.1` E2E tests verifying cross-platform blocks (`ADMIN` on `client`, `USER` on `cms`, `client` Owner token on `/owner/*`), unverified/blocked errors, and `aud`-preserving token refresh.

### Tests for User Story 1

- [X] T013 [P] [US1] Write unit tests for `signIn` and `refreshToken` (audience isolation, default `client`, `isEmailVerified`, `ACTIVE`, consistent `refreshToken`) in `src/services/auth.service.spec.ts`
- [X] T014 [P] [US1] Write unit tests for `JwtStrategy.validate` and `RolesGuard.canActivate` (`aud` enforcement and blacklist checks) in `src/common/jwt/jwt.strategy.spec.ts` and `src/common/guards/role.guard.spec.ts`

### Implementation for User Story 1

- [X] T015 [P] [US1] Add optional `audience?: 'client' | 'cms'` validation to `SignInRequestDto` in `src/dtos/auth/signIn.dto.ts`
- [X] T016 [US1] Update `AuthService.signIn` and `AuthService.refreshToken` in `src/services/auth.service.ts` with `@HttpCode(200)` in `src/controllers/auth.controller.ts` to validate `TBUserDefault.isEmailVerified` and `TBUserDefault.status` (distinct blocked vs inactive messages per `data-model.md`), enforce `ADMIN`/`USER` audience rules, issue `aud` on access & refresh tokens, and always return `refreshToken` on sign-in (depends on T011, T015)
- [X] T017 [P] [US1] Apply `@Audience('cms')` to all CMS controllers (`src/controllers/admin/owner.controller.ts`, `src/controllers/admin/location.controller.ts`, `src/controllers/owner/location.controller.ts`) plus `replyReview` and `updateVisibility` in `src/controllers/location-review.controller.ts` (depends on T010, T011)
- [X] T018 [US1] Add `UC-01.1` E2E specs (role/platform blocks, unverified/blocked rejections, cross-scope `403`, refresh preserving `aud`) in `test/uc01-account.e2e-spec.ts` (depends on T003, T016, T017)

**Checkpoint**: `UC-01.1` passes unit and E2E tests independently.

---

## Phase 4: User Story 2 - Complete Session Sign-Out & Revocation (`UC-01.2`) (Priority: P1)

**Goal**: Make logout idempotent across expired/repeated calls and block revoked sessions on REST, refresh, and both SSE streams without logging raw tokens.

**Independent Test**: Run `stream-auth.service.spec.ts`, `auth.service.spec.ts` logout specs, and `UC-01.2` E2E specs confirming revoked sessions fail on REST, refresh, `/notifications/stream/:userId`, and `/transactions/stream`.

### Tests for User Story 2

- [X] T019 [P] [US2] Write unit tests for `StreamAuthService` (signature, `TBTokenBlacklist.jti`, `ACTIVE`, `aud`) in `src/common/jwt/stream-auth.service.spec.ts`
- [X] T020 [P] [US2] Add unit tests for idempotent `AuthService.logout` (signature check with `ignoreExpiration`, duplicate `jti`, expired token) in `src/services/auth.service.spec.ts`

### Implementation for User Story 2

- [X] T021 [US2] Mark `AuthController.logout` as `@Public() @HttpCode(200)` in `src/controllers/auth.controller.ts` and update `AuthService.logout` in `src/services/auth.service.ts` to verify tokens (`ignoreExpiration: true`), idempotently insert `TBTokenBlacklist.id`, `TBTokenBlacklist.jti`, `TBTokenBlacklist.userId`, `TBTokenBlacklist.expiresAt`, `TBTokenBlacklist.createdAt` (`data-model.md`) via `orIgnore()`, and emit `session.revoked` via `EventEmitter2`
- [X] T022 [P] [US2] Add `findPaymentOwnerId` helper in `src/repositories/payment.repository.ts` and wire `AuthModule` into `src/modules/notification.module.ts` and `src/modules/bookingProcess.module.ts` (depends on T012)
- [X] T023 [US2] Replace inline `assertStreamToken` with `StreamAuthService` + `takeUntil` on `session.revoked` in `src/controllers/notification.controller.ts` and `src/controllers/bookingProcess.controller.ts` (removing raw token `console.log` and enforcing payment ownership) (depends on T012, T022)
- [X] T024 [US2] Add `UC-01.2` E2E specs (repeat/expired logout, blacklisted REST/refresh/SSE rejection, payment SSE IDOR rejection) in `test/uc01-account.e2e-spec.ts` (depends on T003, T021, T023)

**Checkpoint**: `UC-01.2` passes unit and E2E tests independently.

---

## Phase 5: User Story 3 - Email-Verified Account Registration (`UC-01.6`) (Priority: P1)

**Goal**: Require 6-digit `REG` Email OTP verification before setting `TBUserDefault.isEmailVerified = true` and allowing sign-in.

**Independent Test**: Run `OTP.service.spec.ts`, `auth.service.spec.ts` registration specs, and `UC-01.6` E2E specs verifying unverified sign-in block, invalid/expired OTP rejection, and post-OTP sign-in success.

### Tests for User Story 3

- [X] T025 [P] [US3] Write unit tests for purpose-bound `OtpService` (`REG` duplicate email conflict, `100000`–`999999` generation, `isUsed` invalidation, expiry) in `src/services/OTP.service.spec.ts`
- [X] T026 [P] [US3] Add unit tests for `AuthService.signUp` (`isEmailVerified = false` + `REG` OTP dispatch) and `verifyEmail` in `src/services/auth.service.spec.ts`

### Implementation for User Story 3

- [X] T027 [P] [US3] Extend `OtpRequestDto` and `VerifyOtpDto` with optional `purpose?: OtpPurpose` in `src/dtos/OTP.dto.ts`, create `VerifyEmailDto` in `src/dtos/auth/verifyEmail.dto.ts`, and align `SignUpRequestDto` fields (`TBUserDefault.email`, `TBUserDefault.password`, `TBUserProfile.fullName`, `TBUserProfile.phoneNumber` per `data-model.md`) in `src/dtos/auth/signUp.dto.ts`
- [X] T028 [US3] Update `OtpRepository` in `src/repositories/otp.repository.ts` to filter/invalidate by `TBOTP.email`, `TBOTP.purpose`, `TBOTP.isUsed`, `TBOTP.expiresAt`, `TBOTP.resetToken`, `TBOTP.tokenExpiresAt` (`data-model.md`) (depends on T005)
- [X] T029 [US3] Update `OtpService` in `src/services/OTP.service.ts` (`crypto.randomInt(100000, 1000000)`, purpose pre-checks via `AuthRepository`, marking `TBOTP.isUsed = true` on verify/supersede, skipping `resetToken` for `REG`, keeping SMTP mail dispatch outside DB transactions) and add `@HttpCode(200)` in `src/controllers/OTP.controller.ts` (depends on T027, T028)
- [X] T030 [US3] Update `AuthRepository.markEmailVerified` in `src/repositories/auth.repository.ts`, update `AuthService.signUp` (`TBUserDefault.isEmailVerified = false`, updating & resending OTP if email exists unverified, dispatching SMTP outside DB transaction) and `verifyEmail` in `src/services/auth.service.ts`, and expose `@Public() @Post('verify-email') @HttpCode(200)` in `src/controllers/auth.controller.ts` (depends on T029)
- [X] T031 [US3] Add `UC-01.6` E2E specs (duplicate email `409`, pre-OTP sign-in rejection, wrong/expired OTP rejection, valid `REG` OTP activation + sign-in) in `test/uc01-account.e2e-spec.ts` (depends on T003, T030)

**Checkpoint**: `UC-01.6` passes unit and E2E tests independently.

---

## Phase 6: User Story 4 - Password Recovery via Email OTP (`UC-01.5`) (Priority: P1)

**Goal**: Reject unregistered emails before sending `RESET` OTP, enforce single-use `resetToken` & password strength rules on `POST /auth/reset-password`, and allow sign-in with new password.

**Independent Test**: Run `OTP.service.spec.ts`, `auth.service.spec.ts` reset-password specs, and `UC-01.5` E2E specs.

### Tests for User Story 4

- [X] T032 [P] [US4] Add unit tests for `RESET` email-existence check (`404`), `resetToken` consumption, and `resetPassword` in `src/services/OTP.service.spec.ts` and `src/services/auth.service.spec.ts`

### Implementation for User Story 4

- [X] T033 [P] [US4] Add password strength validation on `ResetPasswordDto.password` (`TBUserDefault.password` per `data-model.md`) in `src/dtos/auth/forgotPassword.dto.ts`
- [X] T034 [US4] Enforce registered-email pre-check for `OtpPurpose.RESET` in `OtpService.sendOtp` (`src/services/OTP.service.ts`), ensure `AuthService.resetPassword` (`src/services/auth.service.ts`) hashes `TBUserDefault.password` (`data-model.md`) and consumes `TBOTP`, and set `@HttpCode(200)` on `resetPassword` in `src/controllers/auth.controller.ts` (depends on T029, T033)
- [X] T035 [US4] Add `UC-01.5` E2E specs (unregistered email `404` without mail dispatch, invalid/expired/reused OTP rejection, successful password reset + sign-in) in `test/uc01-account.e2e-spec.ts` (depends on T003, T034)

**Checkpoint**: `UC-01.5` passes unit and E2E tests independently.

---

## Phase 7: User Story 5 - Password Change (`UC-01.3`) (Priority: P2)

**Goal**: Enforce password strength and optional `confirmPassword` matching alongside current-password verification on `POST /users/me/change-password`.

**Independent Test**: Run `auth.service.spec.ts` change-password specs and `UC-01.3` E2E specs.

### Tests for User Story 5

- [X] T036 [P] [US5] Add unit tests for `changePassword` (current password mismatch, strength & `confirmPassword` mismatch, success) in `src/services/auth.service.spec.ts`

### Implementation for User Story 5

- [X] T037 [US5] Add strength validation (`TBUserDefault.password` per `data-model.md`) and optional matching `confirmPassword` validation to `ChangePasswordDto` in `src/dtos/auth/changePassword.dto.ts`, update `AuthService.changePassword` in `src/services/auth.service.ts`, and set `@HttpCode(200)` on `changePassword` in `src/controllers/user.controller.ts`
- [X] T038 [US5] Add `UC-01.3` E2E specs (wrong current password `400`, weak/mismatched new password `400`, valid update + re-login) in `test/uc01-account.e2e-spec.ts` (depends on T003, T037)

**Checkpoint**: `UC-01.3` passes unit and E2E tests independently.

---

## Phase 8: User Story 6 - Personal Profile Update (`UC-01.4`) (Priority: P2)

**Goal**: Allow authenticated users to view and update `fullName`, `phoneNumber` (with format validation), and `avatarUrl` (with URL validation, no bio field per `Q-03`).

**Independent Test**: Run `user.service.spec.ts` profile specs and `UC-01.4` E2E specs.

### Tests for User Story 6

- [X] T039 [P] [US6] Write unit tests for `UserService.getCurrentUser` and `UserService.updateCurrentUser` (`fullName`, `phoneNumber`, `avatarUrl`, empty payload rejection) in `src/services/user.service.spec.ts`

### Implementation for User Story 6

- [X] T040 [US6] Extend `UpdateCurrentUserRequestDto` with validated `phoneNumber` (`TBUserProfile.phoneNumber`) and optional `avatarUrl` (`TBUserProfile.avatarUrl`), keeping `TBUserProfile.id` and `TBUserProfile.fullName` (`data-model.md`), in `src/dtos/user/user.dto.ts` and update `UserService.normalizeUpdatePayload` in `src/services/user.service.ts`
- [X] T041 [US6] Add `UC-01.4` E2E specs (`GET /users/me`, `PATCH /users/me` updating `fullName`/`phoneNumber`/`avatarUrl`, invalid phone/URL `400`, unauthorized `401`) in `test/uc01-account.e2e-spec.ts` (depends on T003, T040)

**Checkpoint**: `UC-01.4` passes unit and E2E tests independently.

---

## Phase 9: User Story 7 - Owner Registration Application (`UC-01.7`) (Priority: P2)

**Goal**: Enable both logged-in Customer upgrade (`POST /users/me/owner-request`) and unauthenticated visitor direct sign-up (`POST /auth/owner-register`) with required `businessName` + `businessAddress`, optional `identityDocUrl` + `description` (`Q-02`), Email OTP verification, `tb_owner_application` persistence, and Admin notifications.

**Independent Test**: Run `user.service.spec.ts` + `auth.service.spec.ts` owner-application specs and `UC-01.7` E2E specs.

### Tests for User Story 7

- [X] T042 [P] [US7] Add unit tests for `UserService.submitOwnerRequest` and `AuthService.registerOwner` (OTP verification, duplicate `PENDING`/`APPROVED` rejection, Admin notification dispatch) in `src/services/user.service.spec.ts` and `src/services/auth.service.spec.ts`

### Implementation for User Story 7

- [X] T043 [P] [US7] Create `OwnerRequestDto` in `src/dtos/user/ownerRequest.dto.ts` and `OwnerRegisterDto` in `src/dtos/auth/ownerRegister.dto.ts` enforcing `TBOwnerApplication.businessName`, `TBOwnerApplication.businessAddress`, optional `TBOwnerApplication.identityDocUrl`, optional `TBOwnerApplication.description`, `TBUserDefault.email`, `TBUserDefault.password`, `TBUserProfile.fullName`, `TBUserProfile.phoneNumber` (`data-model.md`), and mutual requirement of `verificationToken` or `otp`
- [X] T044 [P] [US7] Create `OwnerApplicationRepository` in `src/repositories/owner-application.repository.ts` persisting `TBOwnerApplication` (`TBOwnerApplication.id`, `TBOwnerApplication.userId`, `TBOwnerApplication.status`, `TBOwnerApplication.businessName`, `TBOwnerApplication.businessAddress`, `TBOwnerApplication.identityDocUrl`, `TBOwnerApplication.description` per `data-model.md`) (depends on T006)
- [X] T045 [US7] Register `TBOwnerApplication` + `OwnerApplicationRepository` in `src/modules/user.module.ts` and `src/modules/auth.module.ts` (decoupled from `NotificationModule` via `EventEmitter2`), and add `@OnEvent('owner-application.submitted')` listener in `src/services/notification.service.ts` + `src/modules/notification.module.ts` (depends on T044)
- [X] T046 [US7] Implement `UserService.submitOwnerRequest` (`src/services/user.service.ts`) + `@Audience('client') @Post('me/owner-request')` in `src/controllers/user.controller.ts`, and `AuthService.registerOwner` (`src/services/auth.service.ts`) + `@Public() @Post('owner-register')` in `src/controllers/auth.controller.ts` updating `TBUserDefault.ownerRequestStatus`, `TBUserDefault.isApplyingForOwner`, `TBUserDefault.isEmailVerified` (`data-model.md`) and emitting `owner-application.submitted` asynchronously outside DB transactions (depends on T029, T043, T045)
- [X] T047 [US7] Add `UC-01.7` E2E specs (logged-in Customer upgrade, direct visitor registration, missing fields `400`, missing/invalid OTP rejection, duplicate pending conflict, Admin notification check) in `test/uc01-account.e2e-spec.ts` (depends on T003, T046)

**Checkpoint**: `UC-01.7` passes unit and E2E tests independently.

---

## Phase 10: Polish & Cross-Cutting Verification

**Purpose**: Full verification gate across all UC-01 stories, build/lint checks, and audit synchronization.

- [X] T048 Update Swagger/OpenAPI decorators (`@ApiOperation`, `@ApiResponse`, `@ApiProperty`, `@ApiBearerAuth`) across all new/modified UC-01 DTOs and controllers (`src/controllers/auth.controller.ts`, `src/controllers/user.controller.ts`, `src/controllers/OTP.controller.ts`, `src/dtos/**`) per Constitution Principle IV
- [X] T049 Run full internal unit suite (`npm test -- --runInBand`) and E2E suite (`npm run test:e2e -- --runInBand`, including `< 500 ms` latency checks per `SC-006`) in `d:\DATN\CODE\be-datn`
- [X] T050 Run `npm run lint` and `npm run build` in `d:\DATN\CODE\be-datn` and resolve any warnings/errors
- [X] T051 Update `UC-01.1`–`UC-01.7` status and evidence in `d:\DATN\CODE\be-datn\docs\usecase-audit.md` (and `docs/gap-analysis.md` UC-01 items) after all tests pass

---

## Dependencies & Execution Order

- **Phase 1 (Setup)** -> **Phase 2 (Foundational)** -> **Phases 3–9 (User Stories US1–US7)** -> **Phase 10 (Polish)**.
- Within User Stories: `US1` (T013–T018) and `US2` (T019–T024) depend only on Phase 2; `US3` (`OTP` + `signUp`, T025–T031) establishes `OtpPurpose` & `OtpRepository`, which `US4` (`RESET` OTP) and `US7` (`OWN` OTP) depend on (`T029`); `US5` and `US6` can run in parallel after Phase 2.
- Within every User Story: **Unit tests -> DTO/Entity/Repository -> Service/Controller -> E2E tests**.

## Parallel Opportunities

- Phase 2: `T004`, `T005`, `T006`, `T007`, `T009`, `T010` touch separate files and run in parallel.
- After Phase 2 + `T029` (`OtpService`): `US1`, `US2`, `US4`, `US5`, `US6`, `US7` can progress concurrently across distinct DTOs/specs.

## Implementation Strategy

1. **MVP First**: Complete Phase 1 + Phase 2 + `US1` (`UC-01.1`) + `US2` (`UC-01.2`) + `US3` (`UC-01.6`) to lock down authentication security boundaries.
2. **Incremental Delivery**: Add `US4` (`UC-01.5`), `US5` (`UC-01.3`), `US6` (`UC-01.4`), and `US7` (`UC-01.7`), validating each story's unit + E2E specs before Phase 10 final verification.
