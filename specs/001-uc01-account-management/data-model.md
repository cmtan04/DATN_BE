# Data Model: Account Management & Authentication (`UC-01`)

**Feature**: `001-uc01-account-management` | **Date**: `2026-12-16` | **Reference**: Tuần 5 ERD §4.2

---

## 1. Entities & Constrained Fields

### `TBUserDefault` (`tb_user_default` — existing `src/entities/user/user_default.entity.ts`)

| Field (`Entity.field`) | Type / SQL | Constraints & Validation Rules |
| :--- | :--- | :--- |
| `TBUserDefault.id` | `int` (PK, auto-increment) | Inherited from `BaseEntity`; unique primary key |
| `TBUserDefault.email` | `varchar(255)` | Required, valid email, max 255, unique per account |
| `TBUserDefault.password` | `varchar(255)` | Required, bcrypt hash (`ROUNDS = 10`); raw input min 6 chars, max 255, >= 1 letter & >= 1 digit |
| `TBUserDefault.userRole` | `int` (`UserRole`) | Required; enum `0=ADMIN`, `1=OWNER`, `2=USER` |
| `TBUserDefault.status` | `int` (`UserStatus`) | Required; enum `0=ACTIVE`, `1=INACTIVE`, `2=BLOCKED` |
| `TBUserDefault.isEmailVerified` | `boolean` | Default `false`; `true` only after `REG` OTP verification (or `OWN` OTP direct registration) |
| `TBUserDefault.isApplyingForOwner` | `boolean` | Default `false`; `true` while `ownerRequestStatus === PENDING` |
| `TBUserDefault.ownerRequestStatus` | `int` (`OwnerRequestStatus`) | Required, default `0=NONE`; enum `0=NONE`, `1=PENDING`, `2=APPROVED`, `3=REJECTED` |
| `TBUserDefault.userProfileId` | `int` (FK) | Non-null integer column (remove erroneous `@PrimaryColumn` if safe via migration; keep single `id` PK) |

---

### `TBUserProfile` (`tb_user_profile` — existing `src/entities/user/user_profile.entity.ts`)

| Field (`Entity.field`) | Type / SQL | Constraints & Validation Rules |
| :--- | :--- | :--- |
| `TBUserProfile.id` | `int` (PK, auto-increment) | Inherited from `BaseEntity` |
| `TBUserProfile.fullName` | `varchar(255)` | Required, trimmed non-empty string, min 1, max 255 |
| `TBUserProfile.phoneNumber` | `varchar(255)` | Required, trimmed string, max 50, regex `^(\+84\|0)[0-9]{8,10}$` |
| `TBUserProfile.avatarUrl` | `varchar(500)` (nullable) | Optional, valid URL (`require_tld: false`), max 500 |

*(Note: Per `Q-03` decision, no personal `bio`/`description` column is added to `TBUserProfile`.)*

---

### `TBOTP` (`otp` — existing `src/entities/otp.entity.ts`, extended)

| Field (`Entity.field`) | Type / SQL | Constraints & Validation Rules |
| :--- | :--- | :--- |
| `TBOTP.id` | `int` (PK, auto-increment) | Primary key |
| `TBOTP.email` | `varchar(255)` | Required, indexed, max 255 |
| `TBOTP.otp` | `varchar(10)` (nullable) | 6-digit numeric string (`100000`–`999999`), nullable once exchanged for `resetToken` |
| `TBOTP.purpose` | `varchar(10)` (`OtpPurpose`) | Required, default `'RESET'`; enum `'REG' \| 'RESET' \| 'OWN'` |
| `TBOTP.isUsed` | `boolean` | Required, default `false`; set `true` upon consumption or superseding OTP |
| `TBOTP.expiresAt` | `datetime` (nullable) | 5 minutes from OTP generation |
| `TBOTP.resetToken` | `varchar(255)` (nullable, unique) | 64-char hex token returned after `verifyOtp` |
| `TBOTP.tokenExpiresAt` | `datetime` (nullable) | 5 minutes from verification |

---

### `TBTokenBlacklist` (`tb_token_blacklist` — existing `src/entities/token_blacklist.entity.ts`)

| Field (`Entity.field`) | Type / SQL | Constraints & Validation Rules |
| :--- | :--- | :--- |
| `TBTokenBlacklist.id` | `int` (PK, auto-increment) | Primary key |
| `TBTokenBlacklist.jti` | `varchar(36)` | Required, `UNIQUE` index `IDX_TOKEN_BLACKLIST_JTI`, UUID length <= 36 |
| `TBTokenBlacklist.userId` | `int` | Required owner user ID |
| `TBTokenBlacklist.expiresAt` | `timestamp` | Required token expiry timestamp (used by cleanup cron) |
| `TBTokenBlacklist.createdAt` | `timestamp` | Auto-generated revocation timestamp |

---

### `TBOwnerApplication` (`tb_owner_application` — **NEW** `src/entities/user/owner_application.entity.ts`)

| Field (`Entity.field`) | Type / SQL | Constraints & Validation Rules |
| :--- | :--- | :--- |
| `TBOwnerApplication.id` | `int` (PK, auto-increment) | Inherited from `BaseEntity` |
| `TBOwnerApplication.userId` | `int` (FK -> `tb_user_default.id`) | Required; indexed composite `IDX_OWNER_APP_USER_STATUS (userId, status)` |
| `TBOwnerApplication.businessName` | `varchar(255)` | Required, trimmed non-empty string, max 255 |
| `TBOwnerApplication.businessAddress` | `varchar(500)` | Required, trimmed non-empty string, max 500 |
| `TBOwnerApplication.identityDocUrl` | `varchar(500)` (nullable) | Optional, valid URL (`require_tld: false`), max 500 |
| `TBOwnerApplication.description` | `text` (nullable) | Optional, max 2000 |
| `TBOwnerApplication.status` | `varchar(20)` (`OwnerApplicationStatus`) | Required, default `'PENDING'`; enum `'PENDING' \| 'APPROVED' \| 'REJECTED'` |
| `TBOwnerApplication.rejectReason` | `text` (nullable) | Optional (populated by Admin in `UC-09.4`) |
| `TBOwnerApplication.reviewedBy` | `int` (nullable) | Optional Admin `userId` (`UC-09.4`) |
| `TBOwnerApplication.reviewedAt` | `timestamp` (nullable) | Optional review timestamp (`UC-09.4`) |

---

## 2. State Transitions

1. **Generated** (`isUsed = false`, `expiresAt = now + 5m`) -> invalidated (`isUsed = true`) if superseded by a newer OTP for `(email, purpose)` OR consumed on `verifyOtp`.
2. **Registration (`purpose = 'REG'`)**: `verifyOtp` (or `POST /auth/verify-email`) sets `TBOTP.isUsed = true` and activates `TBUserDefault.isEmailVerified = true` directly without issuing a `resetToken`.
3. **Password Reset (`purpose = 'RESET'`) & Owner Application (`purpose = 'OWN'`)**: `verifyOtp` sets `TBOTP.isUsed = true` and issues `resetToken` (`tokenExpiresAt = now + 5m`), which is consumed and removed upon `reset-password`, `owner-request`, or `owner-register` (or `otp` can be verified atomically when `verificationToken` is omitted).
3. **Owner Application (`UC-01.7`)**:
   - Customer (`ownerRequestStatus = NONE | REJECTED`, no active `PENDING`/`APPROVED` row) -> submits valid application + verified `OWN` OTP -> `TBOwnerApplication.status = 'PENDING'`, `TBUserDefault.ownerRequestStatus = PENDING (1)`, `isApplyingForOwner = true`.

## 3. Migration Scope

- Add TypeORM migration in `src/migrations/` creating `tb_owner_application` (`IDX_OWNER_APP_USER_STATUS`) and adding `purpose` + `isUsed` columns to `otp` (and fixing `tb_user_default` PK metadata alignment).
