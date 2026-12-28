# API & Stream Contracts: `UC-01` Account Management (`be-datn`)

**Feature**: `001-uc01-account-management` | **Date**: `2026-12-16`

---

## 1. Authentication & Session Endpoints (`AuthController`)

### `POST /auth/sign-up` (`@Public()`, `UC-01.6`)
- **Request**: `{ email, password, fullName, phoneNumber }` (`password`: min 6 chars, >= 1 letter & >= 1 digit)
- **Behavior**: Rejects existing verified email with `409 Conflict`. If email exists with `isEmailVerified === false`, updates profile/password and resends `REG` OTP; otherwise creates `TBUserProfile` + `TBUserDefault` (`userRole: USER`, `status: ACTIVE`, `isEmailVerified: false`) and dispatches `REG` 6-digit OTP via SMTP asynchronously outside DB transaction.
- **Response (`201 Created`)**: `{ message: string }`

### `POST /auth/verify-email` (`@Public()`, `UC-01.6`, `@HttpCode(200)`)
- **Request**: `{ email, otp }`
- **Behavior**: Delegates to `OtpService.verifyOtp({ email, otp, purpose: REG })` (mutually exclusive with calling `POST /otp/verify` `purpose: 'REG'` — whichever succeeds first consumes the OTP, marks `isUsed = true`, and activates `TBUserDefault.isEmailVerified = true`). Returns `400`/`404` on invalid/expired OTP.
- **Response (`200 OK`)**: `{ success: true, message: string }`

### `POST /auth/sign-in` (`@Public()`, `UC-01.1`, `@HttpCode(200)`)
- **Request**: `{ email, password, rememberMe?: boolean, audience?: 'client' | 'cms' }` (omitted `audience` defaults to `'client'`).
- **Behavior**:
  - Invalid email or password -> `401 Unauthorized ('Invalid email or password')`
  - `status === BLOCKED` -> `401 Unauthorized ('User account is blocked')`; `status === INACTIVE` -> `401 Unauthorized ('User account is inactive')`
  - `!isEmailVerified` -> `401 Unauthorized ('Email is not verified')`
  - `audience === 'client' && role === ADMIN` -> `403 Forbidden`
  - `audience === 'cms' && role === USER` -> `403 Forbidden`
  - Signs `accessToken` (`1d`, `jti`, `aud`) and `refreshToken` (`7d`, `jti`, `aud`, `type: 'refresh'`).
- **Response (`200 OK`)**: `{ message, accessToken, refreshToken }`

### `POST /auth/refresh-token` (`@Public()`, `UC-01.1`, `@HttpCode(200)`)
- **Request**: `{ refreshToken }`
- **Behavior**: Verifies `JWT_REFRESH_SECRET`, `type === 'refresh'`, `jti` not blacklisted, user `ACTIVE` & `isEmailVerified`, role valid for `decoded.aud`; issues new `accessToken` preserving `aud = decoded.aud ?? 'client'`.
- **Revocation**: Rejects (`401`) a token whose `tokenVersion` differs from `tb_user_default.tokenVersion`.
- **Response (`200 OK`)**: `{ message, accessToken }`

### `POST /auth/logout` (`@Public()`, `UC-01.2`, `@HttpCode(200)`)
- **Headers/Body**: `Authorization?: Bearer <accessToken>`, `{ refreshToken?: string, deviceToken?: string }`. `deviceToken` stops pushes to that phone, only if it is registered to the user of the supplied token.
- **Behavior**: Verifies tokens with `ignoreExpiration: true` (ignoring malformed/forged tokens), idempotently inserts `jti` into `tb_token_blacklist` (`orIgnore()`), emits `session.revoked` (`{ userId, jti }`) via `EventEmitter2` so active SSE streams close immediately, and returns `200` even if already expired or called twice.
- **Response (`200 OK`)**: `{ message: 'Logged out successfully' }`

### `POST /auth/unlock-requests` (`@Public()`)
- A blocked user asks the admin to unlock the account; the `401 AUTH_ACCOUNT_BLOCKED` of sign-in also carries `lock`: [account-unlock-api.md](../../023-account-unlock-request/contracts/account-unlock-api.md).

### `POST /auth/reset-password` (`@Public()`, `UC-01.5`, `@HttpCode(200)`)
- **Request**: `{ resetToken, password }` (`password`: min 6 chars, >= 1 letter & >= 1 digit)
- **Behavior**: Resolves `email` from valid unused `RESET` `resetToken`, hashes password, updates `tb_user_default` (also `isEmailVerified = true`: the mailed code proves the email), consumes/removes `RESET` OTP/token records.
- **Revocation**: Increments `tokenVersion`, so every earlier access/refresh token returns `401` and open SSE streams close.
- **Response (`200 OK`)**: `{ message: 'Password reset successfully' }`

### `POST /auth/owner-register` (`@Public()`, `UC-01.7`)
- **Request**: `{ fullName, email, phoneNumber, password, businessName, businessAddress, identityDocUrl?, description?, otp?, verificationToken? }` (at least one of `verificationToken` or `otp` is required; `verificationToken` takes precedence if both supplied).
- **Behavior**: `409` if the email belongs to a verified, blocked or non-`USER` account. An unfinished (unverified) sign-up is taken over once the code is right: its password, name and phone are replaced. Verifies `OWN` OTP (`verificationToken` or `otp`), atomically creates `TBUserProfile` + `TBUserDefault` (`userRole: USER`, `isEmailVerified: true`, `ownerRequestStatus: PENDING`, `isApplyingForOwner: true`) + `TBOwnerApplication` (`PENDING`), and emits `owner-application.submitted` via `EventEmitter2` so `NotificationService` notifies Admins asynchronously.
- **Response (`201 Created`)**: `{ message, applicationId, ownerRequestStatus }`

---

### Rate limit (per IP, per route)
- 10 requests/minute on sign-up, sign-in, verify-email, owner-register, reset-password, unlock-requests, `/otp/send`, `/otp/verify` and `/users/me/change-password`; 300/minute elsewhere. Exceeding returns `429` with `Retry-After`.

## 2. OTP Endpoints (`OtpController`)

### `POST /otp/send` (`@Public()`, `UC-01.5`, `UC-01.6`, `UC-01.7`, `@HttpCode(200)`)
- **Request**: `{ email, purpose?: 'REG' | 'RESET' | 'OWN' }` (defaults to `'RESET'`)
- **Behavior**:
  - `RESET`: `404` if email not registered.
  - `REG`: `409` if verified account already exists.
  - `OWN`: `409` if account already `OWNER` or has `PENDING`/`APPROVED` application.
  - Marks prior unused OTPs for `(email, purpose)` as `isUsed = true`, generates 6-digit OTP (`100000`–`999999`, 5-min TTL), sends SMTP email asynchronously outside DB writes.
  - At most 5 OTPs per `(email, purpose)` per hour, then `429 Too Many Requests`. Applies to the `REG` OTP of `POST /auth/sign-up` as well.
- **Response (`200 OK`)**: `{ success: true, message }`

### `POST /otp/verify` (`@Public()`, `UC-01.5`, `UC-01.6`, `UC-01.7`, `@HttpCode(200)`)
- **Request**: `{ email, otp, purpose?: 'REG' | 'RESET' | 'OWN' }` (defaults to `'RESET'`)
- **Behavior**: Matches latest unused, unexpired OTP for `(email, purpose)`, marks `isUsed = true`.
- **Attempts**: Each OTP accepts 5 attempts (also via `/auth/verify-email` and `/auth/owner-register`). After that even the correct code returns `400`; request a new one.
  - If `purpose === 'REG'`: activates `TBUserDefault.isEmailVerified = true` directly (returns `{ success: true, message }`, omitting `resetToken`).
  - If `purpose === 'RESET' | 'OWN'`: generates 5-min `resetToken` (usable as `resetToken` or `verificationToken`).
- **Response (`200 OK`)**: `{ success: true, message, resetToken? }`

---

## 3. Authenticated User Endpoints (`UserController`)

### `GET /users/me` (`UC-01.4`)
- **Auth**: Bearer JWT (`client` or `cms`)
- **Response (`200`)**: `{ id, email, userRole, status, ownerRequestStatus, profile: { fullName, phoneNumber, avatarUrl? } }`

### `PATCH /users/me` (`UC-01.4`)
- **Auth**: Bearer JWT (`client` or `cms`)
- **Request**: `{ fullName?, phoneNumber?, avatarUrl? }` (at least one field required; `phoneNumber` validated; `avatarUrl` valid URL)
- **Response (`200`)**: Updated `User` DTO

### `POST /users/me/change-password` (`UC-01.3`, `@HttpCode(200)`)
- **Auth**: Bearer JWT (`client` or `cms`)
- **Request**: `{ currentPassword, newPassword, confirmPassword? }` (`newPassword`: min 6 chars, >= 1 letter & >= 1 digit; if `confirmPassword` supplied, must match `newPassword`; verifies `currentPassword`)
- **Revocation**: Same as reset-password. The current session is revoked too; the client must sign in again.
- **Response (`200 OK`)**: `{ message: 'Password changed successfully' }`

### `POST /users/me/owner-request` (`UC-01.7`)
- **Auth**: Bearer JWT (`aud = 'client'`, `USER` role)
- **Request**: `{ businessName, businessAddress, identityDocUrl?, description?, otp?, verificationToken? }` (`otp` and `verificationToken` are optional/deprecated — not required for authenticated customers as of `2026-12-21`; mandatory `OWN` OTP applies only to unauthenticated `POST /auth/owner-register`)
- **Behavior**: Rejects `ADMIN`, rejects existing `OWNER` or `PENDING`/`APPROVED` application (`400`/`409`), creates `TBOwnerApplication` (`PENDING`), updates `TBUserDefault`, emits `owner-application.submitted` via `EventEmitter2` so `NotificationService` notifies Admins asynchronously.
- **Response (`201 Created`)**: Updated `User` DTO (including `ownerRequestStatus: 1`)

---

## 4. Audience Enforcement & SSE Security

- **Audience Matrix (`RolesGuard` + `@Audience(...)`)**:
  - All `/admin/*` controllers (`Admin\OwnerController`, `Admin\LocationController`), `PATCH /location-reviews/:id/visibility`, and `@Role(ADMIN)`: require `aud === 'cms'` (reject `'client'` with `403 Forbidden`).
  - All `/owner/*` controllers (`Owner\LocationController`), `PATCH /location-reviews/:id/reply`: require `aud === 'cms'` (reject `'client'` with `403 Forbidden`).
  - `/users/me/owner-request`, booking/review customer routes: allow `'client'` (`'cms'` denied on `/users/me/owner-request`).
- **SSE (`StreamAuthService`)**:
  - `GET /notifications/stream/:userId?token=...`: verifies JWT, checks `tb_token_blacklist` (`jti`), `UserStatus.ACTIVE`, `isEmailVerified`, and `payload.sub === userId`; subscribes to `session.revoked` (`takeUntil`) matching `jti` or `userId` to terminate already-open streams within 1s upon logout/block.
  - `GET /transactions/stream?paymentId=...&token=...`: verifies JWT, checks `tb_token_blacklist`, `UserStatus.ACTIVE`, `isEmailVerified`, `aud === 'client'`, and `payment.userId === payload.sub` (no raw token logging); terminates on `session.revoked` (`jti` or `userId`).
