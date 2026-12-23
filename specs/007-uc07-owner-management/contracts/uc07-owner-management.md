# API Contract — UC-07 (`007-uc07-owner-management`)

> Thay đổi ngày 2026-12-22, [contract 011](../../011-srs-alignment/contracts/srs-alignment-api.md) thắng khi khác nội dung dưới đây: sửa `address`, quy tắc giảm `quantity` và các trường mới của `GET /owner/location`.

> Thay đổi ngày 2026-12-23, [contract 018](../../018-location-unlock-request/contracts/location-unlock-api.md) thắng khi khác nội dung dưới đây: chi tiết địa điểm đang ẩn hoặc bị khóa, yêu cầu mở khóa, quy tắc ảnh và video.

## Endpoints (`@Role(UserRole.OWNER) @Audience('cms')`)

### 1. `POST /owner/location` (`UC-07.1`, `UC-07.2`)
- Validates `locationTypeId` exists (`400`) and all `services[].serviceId` exist (`400`).
- Persists optional `hourlyPrice` (`>= 1`), `nightlyPrice` (`>= 1`), `minHours` (`>= 1`), `bufferMinutes` (`>= 0`).

### 2. `PATCH /owner/location/:id` (`UC-07.2`–`UC-07.5`)
- Tightens `hourlyPrice` and `nightlyPrice` to `@Min(1)`.
- Adds optional `maxGuestCount`, `locationTypeId`, `isActive`, `services`, `media`.
- Blocks `isActive: true` when `location.isLocked === true` (`403`).
- Blocks reducing `quantity` below active future room demand (`status IN [0, 1, 2, 5]`, `endDate >= CURDATE()`) (`409`).
- Replaces `services` and `media` atomically when provided.

### 3. `GET /owner/bookings` (`UC-07.7`)
- Query: `page`, `limit`, `status`, `bookingType`, `locationId`, `search`, `fromDate`, `toDate`.
- Returns `{ data, meta, statusCounts }` scoped strictly to `location.ownerId === ownerId`.

### 4. `GET /owner/bookings/:bookingCode` (`UC-07.7`)
- Returns full booking + guest + location + latest payment/refund; `404` missing, `403` wrong owner.

### 5. `GET /owner/calendar` (`UC-07.6`)
- Query: `locationId?`, `fromDate?`, `toDate?` (defaults to the current Vietnam month; with one date only, runs to the edge of that date's month).
- Returns `{ fromDate, toDate, locations, bookings }` (non-`CANCELLED` overlapping bookings).
