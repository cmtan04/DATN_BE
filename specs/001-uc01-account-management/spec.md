# Feature Specification: Account Management & Authentication (UC-01)

**Feature Branch**: `001-uc01-account-management`
**Created**: 2026-12-16
**Status**: Draft
**Input**: User description: "Nhóm UC-01 (UC-01.1 – UC-01.7) Quản lý tài khoản cá nhân trên hệ thống StayHub (Backend)"

## Clarifications

### Session 2026-12-16

- Q: When a sign-in request omits target platform scope (client vs management), how should the system handle it? → A: Default omitted platform scope to client (blocking Administrators and blocking management operations); issue management scope only when explicitly requested.
- Q: Which entry modes and profile fields should Owner registration (UC-01.7) require? → A: Support both logged-in Customer upgrade and unauthenticated visitor direct sign-up (both with 6-digit Email OTP verification); require business name and business address, while identity verification document and description remain optional.
- Q: Should personal profile updates (UC-01.4) include a personal bio/description field or stick to full name, phone number, and avatar per Tuần 5 ERD? → A: Stick to Tuần 5 ERD: allow updating full name, phone number, and avatar image only (no personal bio/description field).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Platform-Isolated Sign-In & Session Renewal (UC-01.1) (Priority: P1)

Users (Customers, Property Owners, and Administrators) sign in with their email and password on their authorized platform (Customer/Booking portal & mobile app, or Management portal) and maintain uninterrupted work through automatic session renewal. Each platform strictly enforces role and platform boundaries so management accounts cannot enter customer booking apps, customer accounts cannot enter management portals, and a customer-side session of an Owner cannot invoke management operations.

**Why this priority**: Authentication and platform isolation gate every protected capability across all clients and prevent privilege escalation between customer and management portals.

**Independent Test**: Can be fully tested by signing in across valid and invalid role/platform combinations, verifying unverified or blocked account rejections, renewing an expired short-lived session, and confirming cross-platform access attempts are denied.

**Acceptance Scenarios**:

1. **Given** an active, email-verified Customer or Owner account, **When** the user signs in on the customer booking platform with valid credentials, **Then** the system issues a session scoped exclusively to the customer platform along with a renewal credential.
2. **Given** an active, email-verified Owner or Administrator account, **When** the user signs in on the management platform with valid credentials, **Then** the system issues a session scoped exclusively to the management platform along with a renewal credential.
3. **Given** an Administrator account, **When** sign-in is attempted on the customer booking platform, **Then** the system rejects access and explains the account is not permitted on that platform.
4. **Given** a Customer account, **When** sign-in is attempted on the management platform, **Then** the system rejects access and explains the account lacks management privileges.
5. **Given** an Owner signed in on the customer booking platform, **When** that session is used to invoke a property-management operation, **Then** the system rejects the action due to platform-scope mismatch.
6. **Given** an unverified or suspended account, **When** sign-in is attempted, **Then** the system denies access and returns the specific reason (unverified email or blocked account).
7. **Given** a valid renewal credential for an active user, **When** session renewal is requested, **Then** the system issues a fresh session preserving the original platform scope.

---

### User Story 2 - Complete Session Sign-Out & Revocation (UC-01.2) (Priority: P1)

Authenticated users sign out of their active session so that neither standard operations nor real-time notification streams can reuse the terminated session, even if the user requests sign-out after the session has already expired or repeats the sign-out request.

**Why this priority**: Session revocation prevents unauthorized reuse of leaked credentials across both standard requests and long-lived notification channels.

**Independent Test**: Can be fully tested by signing out of an active session, attempting to reuse the terminated session on standard endpoints, renewal requests, and real-time notification streams, and repeating sign-out with an already-revoked or expired session.

**Acceptance Scenarios**:

1. **Given** a logged-in user with a valid session, **When** the user signs out, **Then** the session identifier (and renewal credential if provided) is recorded in the revoked-session list and the sign-out succeeds.
2. **Given** a session that has been signed out, **When** any subsequent request or real-time notification stream attempts to use that session or renewal credential, **Then** the system rejects the request as unauthorized.
3. **Given** a user whose session has already expired or who submits sign-out more than once for the same session, **When** sign-out is requested, **Then** the system completes sign-out cleanly without server failure.

---

### User Story 3 - Email-Verified Account Registration (UC-01.6) (Priority: P1)

New Customers register with their full name, email, phone number, and password, and must verify ownership of their email address using a 6-digit One-Time Passcode (OTP) within 5 minutes before their account becomes verified and eligible to sign in.

**Why this priority**: Enforcing email OTP verification on sign-up eliminates unverified spam accounts and ensures reliable contact delivery for booking tickets and notifications.

**Independent Test**: Can be fully tested by registering a new email, verifying sign-in is blocked prior to OTP verification, rejecting wrong/expired OTPs, verifying with the valid 6-digit OTP, and confirming sign-in succeeds afterward.

**Acceptance Scenarios**:

1. **Given** an unverified email address not yet registered, **When** a visitor submits valid registration details, **Then** the account is created in an unverified state and a 6-digit OTP valid for 5 minutes is sent to that email (if an existing unverified account re-registers, the system updates its registration details, refreshes the unverified state, and resends a fresh 6-digit OTP; verified accounts are rejected).
2. **Given** an unverified newly registered account, **When** the user attempts to sign in before verifying the OTP, **Then** the system rejects sign-in and prompts for email verification.
3. **Given** a valid 6-digit OTP submitted within 5 minutes, **When** verification completes, **Then** the account is marked email-verified, the OTP is marked used, and the user can sign in.
4. **Given** an email already belonging to an existing verified account, **When** registration is submitted, **Then** the system rejects the request with a duplicate-account conflict error.
5. **Given** an incorrect or expired OTP, **When** verification is attempted, **Then** the account remains unverified and the user may request a new OTP.

---

### User Story 4 - Password Recovery via Email OTP (UC-01.5) (Priority: P1)

Users who forget their password request a 6-digit Email OTP, verify the code within 5 minutes to receive a short-lived reset authorization, and set a new password meeting security rules while invalidating the consumed OTP.

**Why this priority**: Self-service password recovery prevents user lockouts without manual administrative intervention while keeping reset authorization strictly bound to verified email ownership.

**Independent Test**: Can be fully tested by requesting an OTP for registered vs unregistered emails, validating wrong/expired OTP rejection, completing password reset with valid strength, and verifying login works with the new password and fails with the old password.

**Acceptance Scenarios**:

1. **Given** an unregistered email address, **When** password recovery OTP is requested, **Then** the system rejects the request and informs the caller no matching account exists without sending an email.
2. **Given** a registered email address, **When** password recovery OTP is requested, **Then** a 6-digit OTP valid for 5 minutes is generated for password reset and dispatched via email.
3. **Given** a valid OTP verified within 5 minutes, **When** the user submits a compliant new password with the reset authorization, **Then** the new password is securely stored, the OTP cannot be reused, and sign-in succeeds with the new password.
4. **Given** an incorrect, already-used, or expired OTP, **When** verification or password reset is attempted, **Then** the system rejects the request.

---

### User Story 5 - Password Change (UC-01.3) (Priority: P2)

Signed-in users change their account password from account settings by supplying their current password, a new password meeting strength requirements, and a matching confirmation password.

**Why this priority**: Lets active users rotate credentials proactively without leaving their authenticated session.

**Independent Test**: Can be fully tested by submitting wrong current password, weak/mismatched new passwords, and valid inputs, then verifying sign-in works with the new password.

**Acceptance Scenarios**:

1. **Given** an authenticated active user, **When** the user submits the correct current password along with a compliant new password and matching confirmation, **Then** the password is updated securely.
2. **Given** an incorrect current password, **When** password change is submitted, **Then** the system rejects the change and preserves the existing password.
3. **Given** a weak new password or non-matching confirmation, **When** password change is submitted, **Then** the system rejects the change with clear validation feedback.

---

### User Story 6 - Personal Profile Update (UC-01.4) (Priority: P2)

Signed-in users view and update their personal profile details—specifically full name, phone number, and avatar image (aligned with the target data schema without a separate personal bio/description field)—with format validation and cross-platform consistency.

**Why this priority**: Keeps traveler and host identity accurate across bookings, reviews, and management views.

**Independent Test**: Can be fully tested by retrieving the current profile, updating valid profile fields including avatar, rejecting invalid phone formats or empty required values, and confirming updates persist on re-read.

**Acceptance Scenarios**:

1. **Given** an authenticated user, **When** valid updates to full name, phone number, and avatar image are submitted, **Then** the saved profile immediately reflects the updated values.
2. **Given** an empty required field or invalid phone number format, **When** profile update is submitted, **Then** the system rejects the update with validation errors.
3. **Given** an unauthenticated or revoked session, **When** profile update is submitted, **Then** the system denies the request.

---

### User Story 7 - Owner Registration Application (UC-01.7) (Priority: P2)

Both logged-in Customers upgrading their account and unauthenticated new visitors registering directly as an Owner submit business details (required business name and business address, plus optional identity verification document and description) with 6-digit Email OTP verification so the application enters pending review and notifies Administrators.

**Why this priority**: Unlocks the Property Owner onboarding pipeline required by administrative review workflows (`UC-09.3`, `UC-09.4`).

**Independent Test**: Can be fully tested by submitting complete business application details with valid OTP, checking duplicate-application and missing-field rejections, verifying the application enters pending status, and confirming an administrative notification is created.

**Acceptance Scenarios**:

1. **Given** complete business details and a verified 6-digit Email OTP for an eligible applicant, **When** the Owner application is submitted, **Then** the application is stored in pending status and Administrators receive a notification.
2. **Given** missing required business fields or an existing pending/approved Owner application for the same account/email, **When** submission is attempted, **Then** the system rejects the request with the corresponding conflict or validation error.
3. **Given** an invalid or expired Email OTP, **When** submission or verification is attempted, **Then** no pending Owner application is created.

---

### Edge Cases

- What happens when a sign-in request omits explicit target platform scope (`client` vs `management`)? The system defaults the omitted scope to `client` (blocking Administrators and rejecting management actions); `management` scope is issued only when explicitly requested.
- What happens when an account is locked/blocked after issuing an active session and the user tries to refresh or keep a real-time notification stream open?
- What happens when a user submits sign-out twice concurrently or consecutively with the exact same session credential?
- What happens when an expired OTP or an already-used OTP is submitted again for registration, password reset, or owner application?
- What happens when a user requests multiple OTPs within a short period—prior unused OTPs for the same email and purpose should become invalid once a new OTP is issued or consumed.
- What happens when an Owner with a client-scoped session attempts to invoke management actions?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST validate target platform scope (`client` vs `management`) during sign-in—defaulting omitted scope to `client` and issuing `management` scope only when explicitly requested—embed the scope and a unique session identifier in issued credentials, and enforce role-to-platform rules (block Administrators on `client`; block Customers on `management`; block `client`-scoped credentials on `management` capabilities).
- **FR-002**: System MUST reject sign-in if the account is blocked, inactive, or has not completed email verification, returning distinct, user-actionable reasons for each state.
- **FR-003**: System MUST issue a valid renewal credential consistently according to authentication policy and preserve the original platform scope when renewing sessions for active, non-revoked users.
- **FR-004**: System MUST verify and revoke session identifiers on sign-out, handle repeated or expired-session sign-outs idempotently without server errors, and reject revoked sessions across all protected requests, renewals, and real-time notification streams.
- **FR-005**: System MUST support changing an authenticated user's password only after verifying the current password, enforcing new password strength rules (minimum 6 characters, containing at least 1 letter and 1 digit), and verifying confirmation match when confirmation is supplied.
- **FR-006**: System MUST allow authenticated users to view and update their full name, phone number (validated against standard phone format), and avatar image (without adding a personal bio/description field).
- **FR-007**: System MUST validate that an email is registered before generating and dispatching a password-reset OTP (`UC-01.5`), and validate that an email does not belong to an already verified/active account before registration (`UC-01.6`, allowing resend for unverified accounts).
- **FR-008**: System MUST generate 6-digit numeric OTPs across the full 6-digit range (`100000`–`999999`) with a 5-minute validity window, bind each OTP to its purpose (`registration`, `password-reset`, `owner-application`), mark consumed OTPs as used, and invalidate superseded codes.
- **FR-009**: System MUST create newly registered Customer accounts as email-unverified (`UC-01.6`) and activate verified status only upon successful 6-digit Email OTP verification.
- **FR-010**: System MUST support Owner registration applications (`UC-01.7`) via both logged-in Customer upgrade and unauthenticated visitor direct sign-up, capturing required business name and business address alongside optional identity verification document reference and description, requiring Email OTP verification, preventing duplicate active/pending applications, storing the pending application record, and notifying Administrators.
- **FR-011**: System MUST maintain full automated test coverage (both internal unit tests and end-to-end verification covering all `UC-01.1`–`UC-01.7` main and exception flows), retaining and committing test suites in the repository.

### Key Entities *(include if feature involves data)*

- **User Account**: Core identity record holding unique email, hashed password, role (`Administrator`, `Owner`, `Customer`), account status (`Active`, `Blocked`), email verification flag, and owner-application status summary.
- **User Profile**: Personal profile linked to a User Account holding full name, phone number, and avatar image reference (no personal bio/description field).
- **One-Time Passcode (OTP)**: Short-lived 6-digit verification record tied to email, purpose (`registration`, `password-reset`, `owner-application`), expiration timestamp (5 minutes), usage flag, and optional short-lived verification token.
- **Revoked Session Record**: Blacklist entry recording unique session identifier, owning account, and expiration timestamp to block credential reuse after sign-out.
- **Owner Application**: Onboarding dossier linked to the applicant holding business name, business address, identity document reference, description, review status (`Pending`, `Approved`, `Rejected`), reviewer reference, review timestamp, and rejection reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of unauthorized cross-platform sign-in attempts (Administrators on customer platform, Customers on management platform) and cross-scope management requests using customer-scoped sessions are rejected with clear authorization errors.
- **SC-002**: 100% of signed-out sessions are rejected within 1 second across standard requests, renewal requests, and real-time notification streams; repeated sign-out attempts produce 0 unexpected server errors.
- **SC-003**: 100% of newly registered Customer accounts require valid 6-digit Email OTP verification before sign-in is permitted, and 100% of expired (>5 minutes) or already-used OTPs are rejected.
- **SC-004**: 100% of password-reset OTP requests for unregistered emails are rejected before email dispatch.
- **SC-005**: 100% of Owner applications persist complete business verification details in pending state and generate an administrative notification upon valid OTP verification.
- **SC-006**: 100% of `UC-01.1`–`UC-01.7` main flows and alternative/exception flows pass both automated internal tests and automated end-to-end tests with zero build or lint errors, with auth/profile/OTP response latency staying under 500 ms in automated E2E execution.

## Assumptions

- Existing email delivery configuration (SMTP) and image upload signing/hosting services remain operational in the target environment.
- Password strength baseline across sign-up, password reset, password change, and owner registration is minimum 6 characters with at least 1 letter and 1 digit.
- Terminology mapping across design documents: `Customer` corresponds to internal role `USER`, and `management` platform corresponds to scope `cms`.
- Per project-level confirmation, automated unit and end-to-end test suites created for `UC-01` will be retained and committed to the repository.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | CONFLICT | Sign-in request missing target platform scope (`client` vs `management`) | Default omitted scope to client; explicit management target required for management scope | RESOLVED | UC-01.1 / User confirmed A | FR-001, US-1 |
| Q-02 | MISSING | Owner registration (`UC-01.7`): logged-in upgrade only vs also direct unauthenticated sign-up | Both logged-in upgrade and direct sign-up with OTP; businessName & businessAddress required, identityDocUrl & description optional | RESOLVED | UC-01.7 / User confirmed A & A1 | FR-010, US-7 |
| Q-03 | CONFLICT | Personal bio/description field in profile (`UC-01.4` SRS vs Tuần 5 ERD `tb_user`) | Stick to Tuần 5 ERD: fullName, phoneNumber, avatarUrl only (no bio field) | RESOLVED | UC-01.4 / User confirmed A | FR-006, US-6 |
