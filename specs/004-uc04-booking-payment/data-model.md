# Data Model — UC-04 (`004-uc04-booking-payment`)

- **Database**: MySQL 8.0 (`hosting_db`)
- **Migration**: `src/migrations/1797638400000-uc04-booking-hold-and-payment.ts`

## 1. Schema Changes

### `tb_booking` (`TBBooking` — `src/entities/booking.entity.ts`)

| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `holdExpiresAt` | `datetime` | `NULL` | Backfilled to `DATE_ADD(createdAt, INTERVAL 10 MINUTE)` for existing `CREATED`/`PENDING_PAYMENT` rows | Authoritative 10-minute temporary hold deadline for checkout validation & expiration cron |

The migration also adds nullable `quotedDepositAmount` (VND). New bookings store the quoted deposit. Legacy rows keep this column null and use existing server-side pricing.

- **Index**: `idx_booking_status_hold_expires` on `("status", "holdExpiresAt")` for fast expiration scanning.
- **Validation / Field Rules**:
  - `TBBooking.holdExpiresAt`: `Date | null`, set at booking creation to `createdAt + 10 minutes`.
  - `TBBooking.note`: `text`, nullable, max length `2000` enforced on `CreateBookingRequestDto.note` and `CheckoutPaymentRequestDto.note`.
  - `TBBooking.totalAmount`: `int`, non-negative integer VND computed strictly server-side from location pricing (`unitPrice * durationUnits * roomNumber`).

### `tb_payment` (`TBPayment` — `src/entities/payment.entity.ts`)

| Column | Type | Nullable | Default / Constraint | Purpose |
|---|---|---|---|---|
| `paidAt` | `datetime` | `NULL` | Set to current timestamp when webhook transitions `UNPAID -> PAID` | Audit timestamp of settled deposit payment |

Nullable JSON `checkoutDetails` retains the VietQR response for checkout retries. Nullable `linkClosedAt` records confirmed PayOS link closure so terminal unpaid attempts can be retried by the scheduler. Nullable `checkoutClaimId` prevents a stalled backend worker from finalizing or retiring an order after another worker claims it.

### `tb_payos_webhook_event` (`TBPayosWebhookEvent` — `src/entities/payos-webhook-event.entity.ts`)

- Existing unique index `IDX_tb_payos_webhook_event_key` on `("payosEventKey")` is preserved and leveraged via atomic `INSERT IGNORE` (`orIgnore()`) so concurrent identical webhooks never fail with `ER_DUP_ENTRY`.

### `tb_refund_request` (`TBRefundRequest` — `src/entities/refund_request.entity.ts`)

- No schema change required; semantic alignment:
  - `TBRefundRequest.totalAmount`: stores the **paid deposit base (`payment.amount`)** from which `refundAmount` and `cancellationFee` are derived (`refundAmount + cancellationFee = payment.amount`).
  - Only persisted when `isPaid && refundPercentage > 0`.

## 2. State Transitions

### Booking (`BookingStatus`)
- `CREATED (0)` -> `PENDING_PAYMENT (1)` (on `POST /transactions/checkout` while `holdExpiresAt > now`)
- `CREATED (0)` / `PENDING_PAYMENT (1)` -> `CONFIRMED (2)` (on valid success PayOS webhook)
- `CREATED (0)` / `PENDING_PAYMENT (1)` -> `CANCELLED (3)` (on customer cancel, PayOS failure webhook, or `BookingExpirationScheduler` after `holdExpiresAt <= now`)
- `CONFIRMED (2)` -> `CANCELLED (3)` (on customer cancel; triggers refund request if `>= 24h`)
- `COMPLETED (4)` -> terminal for UC-04 (cancellation rejected `400 BadRequestException`)

### Payment (`PaymentStatus`)
- `UNPAID (0)` -> `PAID (1)` (on valid success PayOS webhook; sets `paidAt`)
- `UNPAID (0)` -> `FAILED (2)` (on valid failure PayOS webhook)
- `UNPAID (0)` -> `CANCELLED (3)` (on unpaid booking cancellation)
- `UNPAID (0)` -> `EXPIRED (4)` (on 10-minute hold expiration scheduler)
- `PAID (1)` -> `REFUND_PENDING (5)` (on paid cancellation `>= 24h`, `refundPercentage` `50` or `100`)
- `PAID (1)` -> `PAID (1)` (on paid cancellation `< 24h`, `refundPercentage = 0`, `Q-03 = A`)
