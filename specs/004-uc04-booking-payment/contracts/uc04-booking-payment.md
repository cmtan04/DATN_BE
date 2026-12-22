# API & Event Contracts — UC-04 (`004-uc04-booking-payment`)

All endpoints enforce JWT (`aud = "client"`) unless marked `@Public()`.

---

## 1. `POST /booking` (`UC-04.1`)

- **Auth**: Bearer JWT (`aud = "client"`).
- **Request (`CreateBookingRequestDto`)**:
  - `locationId`: `number` (`@IsInt()`, `@Min(1)`)
  - `bookingType?`: `'HOURLY' | 'NIGHTLY'` (default `'NIGHTLY'`)
  - `startDate?` / `endDate?`: `Date` (required when `NIGHTLY`)
  - `startTime?` / `endTime?`: `Date` (required when `HOURLY`)
  - `roomNumber`: `number` (`@IsInt()`, `@Min(1)`)
  - `note?`: `string` (`@IsOptional()`, `@IsString()`, `@MaxLength(2000)`)
  - `totalAmount?`: `number` (optional/ignored by server; always recomputed server-side)
  - `currency?`: `string` (default `'vnd'`)
- **Server Rules**:
  - `location` missing, `!isActive`, or `isLocked` -> `404 NotFoundException`.
  - `location.ownerId === userId` -> `403 ForbiddenException`.
  - Past `startTime`/`startDate`, invalid mode pricing, or `< minHours` -> `400 BadRequestException`.
  - Tier-1 `HoldSlotCacheService` fast pre-check + Tier-2 `INSERT IGNORE` + `SELECT ... FOR UPDATE` + Sweep-Line concurrency check; insufficient rooms -> `400 BadRequestException`.
  - Server computes `totalAmount = unitPrice * durationUnits * roomNumber`, `depositAmount = Math.round(totalAmount * 0.15)`, `holdExpiresAt = new Date(Date.now() + 600_000)`.
  - Emits `BOOKING_CREATED` notifications to Customer & Owner after DB commit.
- **Response (`201 Created`, `CreateBookingResponseDto`)**:
  ```json
  {
    "id": 101,
    "bookingCode": "BK-ABC123",
    "bookingType": "NIGHTLY",
    "locationId": 1,
    "startDate": "2030-05-01T00:00:00.000Z",
    "endDate": "2030-05-03T00:00:00.000Z",
    "startTime": "2030-05-01T07:00:00.000Z",
    "endTime": "2030-05-03T05:00:00.000Z",
    "roomNumber": 1,
    "note": "Phòng yên tĩnh",
    "status": 0,
    "totalAmount": 1600000,
    "depositAmount": 240000,
    "currency": "vnd",
    "holdExpiresAt": "2026-12-18T08:55:00.000Z"
  }
  ```

---

## 2. `POST /transactions/checkout` (`UC-04.2`)

- **Auth**: Bearer JWT (`aud = "client"`).
- **Request (`CheckoutPaymentRequestDto`)**: `{ bookingCode: string, note?: string }`.
- **Server Rules**:
  - `booking` missing or not owned -> `404 NotFoundException`.
  - `booking.status` not in `[CREATED, PENDING_PAYMENT]` -> `400 BadRequestException`.
  - `(booking.holdExpiresAt ?? addMinutes(booking.createdAt, 10)) <= now` -> `400 BadRequestException('Đơn đặt phòng đã hết thời gian giữ chỗ 10 phút')` (checked inside `@Transactional()` **before** PayOS RPC).
  - Repeated checkout reuses the existing payable attempt and saved VietQR response. If the provider created a link but its response was lost, checkout obtains a replacement only after the old link is confirmed closed. A simultaneous request on another instance can receive `409` while the provider request is active.
  - External `IPaymentGateway.createPaymentLink(...)` runs strictly outside DB transaction.
- **Response (`201 Created`, `CheckoutPaymentResponseDto`)**:
  - Includes all PayOS VietQR fields (`orderCode`, `qrCode`, `bankName`, `accountName`, `accountNumber`, `ammount` *(legacy PayOS DTO spelling)*, `description`, `expiredAt`) **plus**:
    - `paymentId`: `number` (for `GET /transactions/stream?paymentId=...`)
    - `depositAmount`: `number` (`payment.amount`)
    - `holdExpiresAt`: `Date`

---

## 3. `POST /transactions/webhook` (`UC-04.2`)

- **Auth**: `@Public()` (PayOS HMAC-SHA256 verified via `IPaymentGateway.verifyWebhook`).
- **Behavior**:
  - Invalid signature -> `400 BadRequestException`.
  - Test order code `123` -> `200 { message: 'Webhook test received successfully' }`.
  - Atomic `INSERT IGNORE` on `tb_payos_webhook_event(payosEventKey)` inside locked transaction: duplicate / concurrent duplicate -> `200 { message: 'Webhook already processed' }`.
  - Pending payment + `code === '00'`: sets `TBPayment.status = PAID`, `TBPayment.paidAt = now`, `TBBooking.status = CONFIRMED`, releases the `HoldSlotCacheService` entry after commit (since Tier-2 DB Sweep-Line now counts the `CONFIRMED` booking, preventing Tier-1 double-counting), emits `payment.succeeded` after commit (async email + in-app + FCM push) and SSE `payment.${payment.id}` event.
  - Pending payment + failure code: sets `TBPayment.status = FAILED`, `TBBooking.status = CANCELLED`, restores availability, releases Tier-1 hold cache, emits SSE `payment.${payment.id}`.
  - Late success after booking already closed/expired -> persists reconciliation event (`verified_late_payment_requires_reconciliation`) without altering closed booking status.
  - Late success, amount mismatch or a second transfer for a settled payment also stores `paymentId` and `amount` on the event and sends each active admin one `GENERAL` notification (`eventKey` `payment:<id>:reconcile:<payosEventKey>`). Refunding is a manual admin decision.

---

## 4. `GET /transactions/stream` (`UC-04.2`)

- **Auth**: `@Public()` endpoint verified by `StreamAuthService.verifyStreamToken(token, 'client')` + payment ownership check (`403` if not owner) + `session.revoked` teardown. Never logs raw JWT.

---

## 5. `POST /transactions/cancel-booking` (`UC-04.3` & `UC-04.4`)

- **Auth**: Bearer JWT (`aud = "client"`).
- **Request (`CancelBookingRequestDto`)**: `{ bookingCode: string, reason?: string, bankName?: string, accountNumber?: string, accountHolder?: string }`.
- **Server Rules**:
  - Ownership check (`404` if not found for user).
  - Status must be `CREATED`, `PENDING_PAYMENT`, or `CONFIRMED` (`400 BadRequestException` if `CANCELLED` or `COMPLETED`).
  - **Unpaid (`CREATED` / `PENDING_PAYMENT`)**: cancels PayOS link if present, updates `TBBooking` to `CANCELLED`, `TBPayment` (if exists) to `CANCELLED`, restores availability, releases Tier-1 hold cache, emits `BOOKING_CANCELLED` to Customer & Owner. If cancelling an unpaid `CREATED` booking with no `TBPayment` row yet, response returns `paymentStatus: PaymentStatus.CANCELLED (3)` (`refundRequestId: null`).
  - If PayOS cannot confirm closure immediately, the booking remains cancelled and a `502` response indicates that the scheduler will retry the link closure. Repeated requests to cancel the already closed booking remain subject to the `400` state rule.
  - **Paid (`CONFIRMED` / `PAID`)**:
    - Exact check-in timestamp: `booking.startTime` (if present, `HOURLY`) else `startDate` at `14:00` GMT+7 (`07:00 UTC`).
    - Hours remaining `diffHours = (checkInAt - now) / 3_600_000`: `>= 72 -> 100%`, `>= 24 -> 50%`, `< 24 -> 0%`.
    - Base amount = `payment.amount` (15% deposit).
    - If `refundPercentage > 0`: requires `bankName`, `accountNumber`, `accountHolder` (`400` if missing); sets `TBPayment.status = REFUND_PENDING`, saves `TBRefundRequest` (`PENDING`), notifies Customer, Owner, and active Admins (`REFUND_REQUESTED`).
    - If `refundPercentage === 0` (`< 24h`): bank details optional, no `TBRefundRequest` saved (`refundRequestId: null`), `TBPayment.status` remains `PAID` (`Q-03 = A`), `TBBooking.status = CANCELLED`, notifies Customer & Owner.
- **Response (`201`, `CancelBookingResponseDto`)**:
  `{ bookingCode, bookingStatus, paymentStatus, refundAmount, cancellationFee, refundPercentage, refundRequestId, message }`

---

## 6. `GET /booking/me` (`UC-04.5`)

- **Auth**: Bearer JWT (`aud = "client"`).
- **Query (`GetUserBookingsRequestDto`)**: `page`, `limit`, `status?` (`0..4`), `search?`.
- **Response (`200 OK`, `GetUserBookingsResponseDto`)**:
  - `data`: `UserBookingItemDto[]` sorted by `createdAt DESC`, each containing:
    - existing fields (`id`, `bookingCode`, `bookingType`, `startDate`, `endDate`, `startTime`, `endTime`, `roomNumber`, `note`, `status`, `totalAmount`, `currency`, `createdAt`, `location`)
    - **new fields**: `holdExpiresAt: Date | null`, `paymentStatus: PaymentStatus | null`, `depositAmount: number | null`, `paidAt: Date | null`, `refundStatus: RefundStatus | null`, `refundAmount: number | null`
  - `meta`: `{ page, limit, total, totalPages }`
  - `summary`: `{ allCount, pendingCount, confirmedCount, completedCount, cancelledCount }` (`pendingCount = CREATED (0) + PENDING_PAYMENT (1)`; `allCount` includes `CREATED (0)` and `PENDING_PAYMENT (1)`).
