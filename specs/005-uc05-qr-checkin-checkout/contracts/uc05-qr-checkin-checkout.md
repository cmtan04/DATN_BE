# API Contract — UC-05 (`005-uc05-qr-checkin-checkout`)

> Thay đổi ngày 2026-12-22, [contract 011](../../011-srs-alignment/contracts/srs-alignment-api.md) thắng khi khác nội dung dưới đây: khung giờ nhận phòng, `processedAt` trong lỗi `409` và thông báo cho khách.

## Schema & Enum Additions
- `BookingStatus.CHECKED_IN = 5` (`src/assets/enum/payment.enum.ts`)
- Migration `1797724800000-uc05-qr-ticket-and-checkin.ts` adds nullable columns to `tb_booking`:
  - `qrTicketToken VARCHAR(512) NULL`
  - `checkedInAt DATETIME NULL`
  - `checkedOutAt DATETIME NULL`
- Signed QR token format: `STH1.<base64url({ v: 1, bid, code, uid, lid, iat })>.<base64url(HMAC-SHA256)>` verified via `timingSafeEqual` using `QR_TICKET_SECRET || JWT_ACCESS_SECRET`.

## Endpoints

### 1. `GET /booking/:bookingCode/ticket` (`UC-05.1`)
- **Auth**: Bearer JWT (`aud = "client"`), booking owner only.
- **Rules**: Missing or not owned -> `404`; status not in `[CONFIRMED (2), CHECKED_IN (5)]` -> `400`; lazily signs and persists `qrTicketToken` if missing.
- **Response (`200 OK`)**: `{ bookingId, bookingCode, qrTicketToken, status, bookingType, startDate, endDate, startTime, endTime, roomNumber, totalAmount, depositAmount, checkedInAt, checkedOutAt, location: { id, name, address }, guest: { id, fullName, phoneNumber, email } }`.

### 2. `POST /booking/check-in` (`UC-05.2`)
- **Auth**: Bearer JWT (`role = OWNER`, `aud = "cms"`), location owner only.
- **Request**: `{ qrToken?: string, bookingCode?: string }` (at least one required).
- **Rules**: Verifies HMAC signature when `qrToken` supplied; locks booking row (`pessimistic_write`); rejects missing (`404`), mismatched token (`400`), wrong owner (`403`), already `CHECKED_IN` (`409`), or not `CONFIRMED` (`400`). Sets `status = CHECKED_IN (5)` and `checkedInAt`.
- **Response (`200 OK`)**: `{ bookingId, bookingCode, status, checkedInAt, checkedOutAt, message }`.

### 3. `POST /booking/complete` (`UC-05.3`)
- **Auth**: Bearer JWT (`role = OWNER`, `aud = "cms"`), location owner only.
- **Request**: `{ bookingCode?: string, bookingId?: number }` (at least one required).
- **Rules**: Locks booking row (`pessimistic_write`); rejects missing (`404`), wrong owner (`403`), already `COMPLETED` (`409`), or not `CHECKED_IN` (`400`). Sets `status = COMPLETED (4)` and `checkedOutAt`.
- **Response (`200 OK`)**: `{ bookingId, bookingCode, status, checkedInAt, checkedOutAt, message }`.
