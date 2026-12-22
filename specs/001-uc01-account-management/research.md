# Phase 0 Research: Account Management & Authentication (`UC-01`)

**Feature**: `001-uc01-account-management` | **Date**: `2026-12-16` | **Spec**: [spec.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/spec.md)

## 1. JWT Audience Isolation (`UC-01.1`, `Q-01`)

- **Decision**: Add `aud: 'client' | 'cms'` to `JwtPayload` (`src/dtos/jwt.dto.ts`) and optional `audience?: 'client' | 'cms'` to `SignInRequestDto` (`src/dtos/auth/signIn.dto.ts`), defaulting omitted `audience` to `'client'`. Enforce role-to-audience rules on sign-in (`ADMIN` blocked on `'client'`; `USER` blocked on `'cms'`), preserve `aud` on `POST /auth/refresh-token`, and enforce `@Audience('cms' | 'client')` in `RolesGuard` (or a dedicated `AudienceGuard` paired with `RolesGuard`).
- **Rationale**: Existing clients (`fe-datn`, `cms-datn`, `mobile-app`) have not yet been updated to pass `audience`. Defaulting omitted `audience` to `'client'` (`Q-01`) prevents breaking current client logins immediately while still blocking `ADMIN` on client and enforcing `aud === 'cms'` on `/admin/*`, `/owner/*`, and owner-only review replies.
- **Alternatives considered**:
  - *Reject missing `audience` with `400` immediately*: Rejected (`Q-01`) because `fe-datn` and `mobile-app` do not yet pass `audience`. Once all clients are upgraded in subsequent UC-01 client phases, making `audience` required is a one-line DTO change.
  - *Infer `aud` from user role*: Rejected because `Owner` (`role = 1`) uses BOTH `client` (booking other venues) and `cms` (managing own venues).

## 2. Idempotent Logout & SSE Stream Security (`UC-01.2`, `UC-02.3`)

- **Decision**:
  1. Mark `POST /auth/logout` with `@Public()` so users with already-expired access tokens can still submit their access/refresh tokens to revoke `refreshToken` and clear client sessions without hitting `401`.
  2. In `AuthService.logout`, verify token signatures (falling back to `jwtService.verify(token, { ignoreExpiration: true })` so forged/garbage tokens are ignored rather than accepted blindly via `decode()`) and insert into `tb_token_blacklist` idempotently using `orIgnore()` (or checking/catching duplicate `jti` `ER_DUP_ENTRY`).
  3. Extract shared `StreamAuthService` (`src/common/jwt/stream-auth.service.ts`) used by `NotificationController.streamNotifications` (`SSE /notifications/stream/:userId`) and `BookingProcessController.streamPaymentStatus` (`SSE /transactions/stream`). Remove `console.log('PAYLOAD:', ...)` from `BookingProcessController`, enforce signature verification, `tb_token_blacklist` `jti` check, `UserStatus.ACTIVE`, `isEmailVerified === true`, `aud` validation, and resource ownership (`payload.sub === userId` for notification stream; `payment.userId === payload.sub` for payment stream).
- **Rationale**: Prevents token leakage in stdout logs, fixes 500 errors on repeated logouts, handles expired access tokens gracefully (`UC-01.2` Alt `3a`), and closes the SSE blacklist/IDOR gap (`BE-09`).
- **Alternatives considered**: Keeping `assertStreamToken` duplicated in two controllers—rejected due to code duplication and missing DB access for blacklist/ownership checks.

## 3. Purpose-Bound OTP Lifecycle & Verification (`UC-01.5`, `UC-01.6`, `UC-01.7`)

- **Decision**:
  1. Align `TBOTP` (`src/entities/otp.entity.ts`) with ERD #4 (`tb_otp`): keep table/entity cleanly mapped with `purpose` (`OtpPurpose`: `'REG' | 'RESET' | 'OWN'`), `isUsed` (`boolean`, default `false`), and existing `otp`, `expiresAt`, `resetToken`, `tokenExpiresAt`.
  2. Fix `crypto.randomInt(100000, 1000000)` (upper bound exclusive -> covers full `100000`–`999999` range).
  3. Extend `OtpRequestDto` and `VerifyOtpDto` with optional `purpose?: OtpPurpose` (default `'RESET'` for backward compatibility with existing forgot-password callers, `'REG'` for registration, `'OWN'` for owner application).
  4. Validate pre-conditions in `OtpService.sendOtp(email, purpose)`:
     - `RESET`: require existing user in `tb_user_default` (`NotFoundException` if missing — satisfies `UC-01.5` Alt `2a`).
     - `REG`: reject if an active/verified user with `email` already exists (`ConflictException` — satisfies `UC-01.6` Alt `2a`).
     - `OWN`: reject if email already has `OWNER` role or an active `PENDING`/`APPROVED` owner application (`ConflictException` — satisfies `UC-01.7` Alt `1a`).
  5. Mark prior unused OTPs for `(email, purpose)` invalid/used before inserting a new OTP; on `verifyOtp`, mark the matching OTP `isUsed = true` and issue a 5-minute single-use verification/reset token bound to `(email, purpose)`.
- **Rationale**: Enforces single-use, purpose-isolated OTPs without breaking existing forgot-password callers that omit `purpose`.
- **Alternatives considered**: Creating separate OTP endpoints per UC—rejected to preserve existing `/otp/send` and `/otp/verify` contract from Tuần 5 §5.2.

## 4. Email-Verified Registration (`UC-01.6`)

- **Decision**:
  1. Update `AuthService.signUp` (`POST /auth/sign-up`) to create `TBUserDefault` with `isEmailVerified: false` (replacing hardcoded `true`), hash password, and trigger `OtpService.sendOtp(payload.email, OtpPurpose.REG)`. If an unverified account already exists for that email, either allow resending verification OTP or return `ConflictException` if already verified.
  2. Update `AuthService.signIn` to check `if (!user.isEmailVerified)` after password check and throw `UnauthorizedException('Email is not verified')` (`UC-01.1` Alt `3a`).
  3. Add `POST /auth/verify-email` (or handle `purpose === OtpPurpose.REG` inside `OtpService.verifyOtp` + `AuthService.verifyEmail`) that validates the 6-digit OTP, sets `user.isEmailVerified = true`, marks OTP `isUsed = true`, and returns `{ success: true, message: ... }`. Supporting both `POST /auth/verify-email` (`{ email, otp }`) and `POST /otp/verify` (`{ email, otp, purpose: 'REG' }`) ensures clean integration across all clients.
- **Rationale**: Closes `BE-02` cleanly while keeping `/otp/send` + `/otp/verify` consistent with SRS & Tuần 5 §5.2.

## 5. Password Policy & Profile Validation (`UC-01.3`, `UC-01.4`, `UC-01.5`, `UC-01.6`, `Q-03`)

- **Decision**:
  1. Enforce consistent password validation (`@MinLength(8)` + regex requiring at least 1 uppercase/lowercase letter and 1 digit, or `@MinLength(6)`? Wait: check existing client rules: `fe-datn` & `mobile-app` validate `>= 6` characters on `ChangePasswordForm`/`SignUp`, while `be-datn` previously had no `@MinLength`. Using `@MinLength(6)` + `@MaxLength(255)` with complexity OR `@MinLength(6)` + letter+number? Wait—existing `SignInRequestDto` example is `'Password@123'`, and SRS `UC-01.3` step 3 specifies "kiểm tra độ mạnh của mật khẩu mới và đối chiếu sự trùng khớp". Using `@MinLength(6)` + `@Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, ...)` on `newPassword` (`ChangePasswordDto`), `password` (`ResetPasswordDto`, `SignUpRequestDto`, `DirectOwnerRegisterDto`) enforces strength without breaking 6–7 char test passwords that include letter+digit, and adding `@Match('newPassword')` `confirmPassword` on `ChangePasswordDto` satisfies `UC-01.3` step 3!).
     -Wait: What if an existing caller sends `ChangePasswordDto` without `confirmPassword`? Make `confirmPassword` required in `ChangePasswordDto`? Wait: `fe-datn` (`ChangePasswordForm`) and `mobile-app` (`ChangePasswordScreen`) send `{ currentPassword, newPassword }` without `confirmPassword`! Let's verify `fe-datn` or `mobile-app`? Wait—we must NOT read other repos unless needed, or we already saw `mobile-app` audit said: `ChangePasswordScreen` collects `currentPassword`, `newPassword`, `confirmPassword`, and `fe-datn` `ChangePasswordForm` sends `changePassword` — let's check what happens if `confirmPassword` is `@IsOptional()` + validated if provided OR required! Making `confirmPassword?: string` optional on the API DTO (and rejecting whenever provided & `!== newPassword`, while requiring `newPassword` strength) preserves backward compatibility with existing web/mobile clients while supporting explicit confirmation checks in API/E2E tests! Even better: document that clearly in `research.md` and `data-model.md`.
  2. For `UpdateCurrentUserRequestDto` (`UC-01.4`, `Q-03`): keep only `fullName`, `phoneNumber`, and `avatarUrl` (no bio/description field per `Q-03`), validate `phoneNumber` against `^(\+84|0)[0-9]{8,10}$` (normalized trimmed phone), and validate `avatarUrl` with `@IsUrl({ require_tld: false })` + `@MaxLength(500)` (nullable/optional).
- **Rationale**: Satisfies `UC-01.3`, `UC-01.4`, and `Q-03` without breaking existing clients.

## 6. Owner Registration Application (`UC-01.7`, `Q-02`)

- **Decision**:
  1. Create `TBOwnerApplication` entity (`src/entities/user/owner_application.entity.ts`, table `tb_owner_application`) matching Tuần 5 ERD #2 (`userId`, `businessName`, `businessAddress`, `identityDocUrl`, `description`, `status`, `rejectReason`, `reviewedBy`, `reviewedAt`, `createdAt`, `updatedAt`, `IDX(userId, status)`).
  2. Create `OwnerApplicationRepository` (`src/repositories/owner-application.repository.ts`) and TypeORM migration (`src/migrations/...`) for `tb_owner_application` and `otp` columns (`purpose`, `isUsed`).
  3. Support **both** entry modes (`Q-02`):
     - **Authenticated Customer upgrade (`POST /users/me/owner-request`)**: Accepts `{ businessName, businessAddress, identityDocUrl?, description?, otp?, verificationToken? }`. Verifies user is `Customer` (`role === USER`), has no `PENDING`/`APPROVED` application, verifies `OWN` Email OTP (via `verificationToken` from `POST /otp/verify` or direct `otp` code), creates `tb_owner_application` (`PENDING`), updates `tb_user_default.ownerRequestStatus = PENDING` + `isApplyingForOwner = true`, and notifies all Admin users via `NotificationService.createMany` (`type: 'OWNER_REQUEST'`).
     - **Unauthenticated visitor direct registration (`POST /auth/owner-register`)**: Accepts `{ fullName, email, phoneNumber, password, businessName, businessAddress, identityDocUrl?, description?, otp?, verificationToken? }`. Checks email uniqueness, verifies `OWN` Email OTP for `email`, atomically creates `TBUserProfile` + `TBUserDefault` (`userRole: USER`, `isEmailVerified: true`, `ownerRequestStatus: PENDING`, `isApplyingForOwner: true`) + `TBOwnerApplication` (`PENDING`), and notifies all Admin users.
  4. Note on `refreshToken` policy (`BE-19`): Issue `refreshToken` on every successful `signIn` (with `7d` TTL when `rememberMe` is true or `1d`/`7d` standard refresh token) so session renewal (`UC-01.1` step 5) works reliably even when `rememberMe` is omitted/false.
- **Rationale**: Covers both `Q-02` flows atomically, aligns 100% with ERD #2 (`tb_owner_application`), and avoids forcing mandatory ID documents on small hosts (`Q-02 A1`).

## 7. Internal Unit & Supertest E2E Testing Strategy

- **Decision**:
  1. Add `"test": "jest"` and `"test:e2e": "jest --config ./test/jest-e2e.json"` to `package.json` (pending explicit user approval since `package.json` is a protected config file).
  2. Unit tests (`src/services/auth.service.spec.ts`, `src/services/OTP.service.spec.ts`, `src/services/user.service.spec.ts`, `src/common/jwt/jwt.strategy.spec.ts`, `src/common/guards/role.guard.spec.ts`, `src/common/jwt/stream-auth.service.spec.ts`) using mocked repositories & services matching existing `src/services/location-review.service.spec.ts` conventions.
  3. HTTP + SSE E2E test suite (`test/uc01-account.e2e-spec.ts` + `test/jest-e2e.json`) booting a real NestJS `INestApplication` with `ValidationPipe`, global `JwtAuthGuard`, and `RolesGuard`, backed by deterministic in-memory repository fakes and spied `MailService` so every `UC-01.1`–`UC-01.7` HTTP route and SSE stream executes end-to-end without mutating production MySQL or sending external emails.
- **Rationale**: Guarantees 100% repeatable internal + E2E pass/fail proof in CI and local environments without external DB/SMTP fragility.
