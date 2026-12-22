# Quickstart & Validation Guide: `001-uc01-account-management`

**Feature**: `UC-01` Account Management & Authentication (`be-datn`)

## 1. Prerequisites

- Node.js >= 20, npm installed in `d:\DATN\CODE\be-datn`.
- `.env` configured for local build/DB migration checks (test suites use isolated NestJS `TestingModule` + in-memory repository fakes, requiring no external SMTP or live PayOS calls).
- Protected `package.json` update approved to expose `npm test` and `npm run test:e2e`.

## 2. Build & Lint Verification

Run from `d:\DATN\CODE\be-datn`:

```powershell
npm run lint
npm run build
```

Expected: both commands exit `0` with zero TypeScript or ESLint errors.

## 3. Internal Unit Tests

Run unit test suites covering `AuthService`, `OtpService`, `UserService`, `JwtStrategy`, `RolesGuard`, and `StreamAuthService`:

```powershell
npm test -- --runInBand
```

Expected: 100% pass across all unit specs (`auth.service.spec.ts`, `OTP.service.spec.ts`, `user.service.spec.ts`, `jwt.strategy.spec.ts`, `role.guard.spec.ts`, `stream-auth.service.spec.ts`, plus existing `location-review.service.spec.ts`).

## 4. End-to-End (HTTP + SSE) UC-01 Verification

Run Supertest E2E suite covering every `UC-01.1`–`UC-01.7` main flow, alternative/exception flow (`2a`, `3a`, `4a`, `5a`), and SSE revocation/IDOR checks defined in [contracts/uc01-auth-user-otp.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/contracts/uc01-auth-user-otp.md) and [data-model.md](file:///d:/DATN/CODE/be-datn/specs/001-uc01-account-management/data-model.md):

```powershell
npm run test:e2e -- --runInBand
```

Expected scenarios passing:
1. `UC-01.1`: `'client'` vs `'cms'` audience isolation (`ADMIN` blocked on `'client'`, `USER` blocked on `'cms'`, `'client'` Owner token blocked on `/owner/*`), unverified/blocked user rejection, and refresh token preserving `aud`.
2. `UC-01.2`: `@Public()` logout revoking `jti`, idempotent repeat logout returning `200`, blacklisted token rejected on `/users/me`, `/auth/refresh-token`, `SSE /notifications/stream/:userId`, and `SSE /transactions/stream`.
3. `UC-01.3`: Password change strength/match validation, wrong current password rejection, and sign-in with updated password.
4. `UC-01.4`: `GET/PATCH /users/me` updating `fullName`, `phoneNumber`, `avatarUrl` and rejecting invalid phone/empty payload.
5. `UC-01.5`: `POST /otp/send` rejecting unregistered email (`404`), verifying 6-digit `RESET` OTP within 5m, rejecting reused/expired OTP, and completing `POST /auth/reset-password`.
6. `UC-01.6`: `POST /auth/sign-up` creating `isEmailVerified = false`, blocking pre-OTP login, verifying `REG` OTP, and allowing post-OTP login.
7. `UC-01.7`: Both `POST /users/me/owner-request` and `POST /auth/owner-register` persisting `tb_owner_application`, notifying Admins, and rejecting duplicate/missing-OTP submissions.
