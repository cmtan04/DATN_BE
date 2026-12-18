# Research & Technical Decisions — UC-03 Location Discovery, Availability Check & Favourites

**Feature**: `003-uc03-location-discovery` | **Date**: 2026-12-18

## 1. `TBLocation.isLocked` Persistent Visibility Flag
- **Decision**: Add `isLocked` (`boolean`, `nullable: false`, `default: false`) to `TBLocation` (`src/entities/location/location.entity.ts`) and deliver it via a dedicated versioned TypeORM migration (`src/migrations/1797552000000-uc03-location-is-locked.ts`).
- **Rationale**: Constitution Principle IV prohibits relying on `synchronize` and requires versioned migrations for schema changes. Both UC-03 public visibility (`isActive = true AND isLocked = false`) and future UC-10 Admin lock/unlock (`BE-14`) depend on `tb_location.isLocked` as a single source of truth.
- **Alternatives Considered**:
  - Overloading `isActive` for both Owner pause and Admin lock: Rejected because Owner pause (`isActive`) and Admin moderation lock (`isLocked`) are distinct states (`UC-07.5` forbids Owner from unpausing an Admin-locked location).

## 2. Accent-Insensitive Keyword Search on Both Name & Address
- **Decision**: In `LocationRepository.baseQueryBuilder`, match `filter.keyword` against BOTH `address.normalFullAddress` and `location.name` using:
  `address.normalFullAddress LIKE :cleanedKeyword OR location.name LIKE :rawKeyword OR REPLACE(LOWER(location.name), 'đ', 'd') LIKE :cleanedKeyword`
  (plus matching `location.name` accent-insensitively on MySQL 8.0 `utf8mb4_0900_ai_ci` collation).
- **Rationale**: `address.normalFullAddress` strips diacritics and converts `đ`/`Đ` -> `d` via `buildCleanedVietNameseString`, whereas `location.name` stores original Vietnamese text (including `đ`/`Đ`, which MySQL `utf8mb4_0900_ai_ci` treats as distinct from `d`). Folding `đ` -> `d` in SQL via `REPLACE(LOWER(location.name), 'đ', 'd')` alongside `utf8mb4_0900_ai_ci` accent-insensitive comparison handles both `"Đà Nẵng"` / `"Da Nang"` and `"Hà Nội"` / `"Ha Noi"` without adding a redundant `normalName` column or breaking existing data.
- **Alternatives Considered**:
  - Adding a `normalName` column to `tb_location`: Rejected under YAGNI / Constitution V; requires backfilling all existing location rows and updating every create/update path, whereas `REPLACE(LOWER(location.name), 'đ', 'd')` works immediately on existing rows.

## 3. Multi-Amenity (`serviceIds`) Filtering (`ALL` Semantics per `Q-01`)
- **Decision**: Accept `serviceIds` on `GetLocationsQueryDto` as an optional array of positive integers (supporting comma-separated query string `?serviceIds=1,2` and repeated query params `?serviceIds=1&serviceIds=2`), deduplicated with `new Set(...)` before querying. When non-empty, filter locations using an `IN`-subquery on `tb_location_service` (`ls.isActive = 1 AND ls.serviceId IN (:...serviceIds)` grouped by `ls.locationId` with `HAVING COUNT(DISTINCT ls.serviceId) = :serviceCount`).
- **Rationale**: Per `Q-01` (`Option C`), a location must offer **all** selected active amenities. Using a grouped `HAVING COUNT(DISTINCT ...)` subquery avoids multiplying rows in the outer location query and works cleanly with `query.getCount()` and pagination.
- **Alternatives Considered**:
  - Joining `tb_location_service` directly in the outer query: Rejected because multi-row joins distort `OFFSET`/`LIMIT` and `getCount()` totals unless `DISTINCT` wrapping is duplicated everywhere.

## 4. Public Visibility vs Authenticated Favourites (`Q-02`)
- **Decision**:
  - When `ownerId === undefined` and `filter.isFavourite !== true`: filter `location.isActive = true AND location.isLocked = false`.
  - When `filter.isFavourite === true`: require `userId !== undefined` in `LocationService.getLocations` (throw `UnauthorizedException` `401` if unauthenticated) and omit the `isActive`/`isLocked` exclusion so previously saved favourites remain returned with explicit `isActive` and `isLocked` flags (`Q-02` `Option B`).
  - `LocationRepository.getLocationDetail`, `LocationRepository.findRelatedLocations`, and `BookingRepository.findLocationForAvailability` + `BookingRepository.getAvailableRooms` (invoked by `BookingService.getAvailableRooms`) enforce `isActive = true AND isLocked = false` and trigger `NotFoundException` (`404`) when missing, inactive, or locked.
  - `LocationService.toggleFavouriteLocation` checks whether the user already has a favourite row: if already saved, allow deletion even if the location became inactive/locked; if not yet saved, require `isActive = true AND isLocked = false` (else `NotFoundException` `404`).
- **Rationale**: Aligns directly with `Q-02` (`Option B`) and `BE-05`: guests and discovery browsing never see paused/locked properties, while authenticated users can always inspect and remove saved favourites that became unavailable.
- **Alternatives Considered**:
  - Returning `null` (`200 OK`) on `getLocationDetail` or `403` on locked detail: Rejected per `UC-03.2` Alt 2a (`NotFoundException` `404` for unavailable/missing public resources).

## 5. Room Availability & Cost Estimation (`UC-03.3`, `Q-03`)
- **Decision**: Extend `GetAvailableRoomsRequestDto` with optional `roomCount` (`@IsInt()`, `@Min(1)`, default `1`) and `GetAvailableRoomsResponseDto` with `{ availableRooms, bookingType, unitPrice, durationUnits, roomCount, estimatedTotal, depositAmount }`.
  - Reject past time ranges: for `HOURLY`, reject when `window.startTime.getTime() < Date.now()`; for `NIGHTLY`, reject when `formatDateString(window.startDate) < formatDateString(new Date())`, allowing same-day check-in dates.
  - Fetch `TBLocation` via `BookingRepository.findLocationForAvailability(locationId)` (`id, isActive, isLocked, quantity, price, hourlyPrice, nightlyPrice, minHours, bufferMinutes`) first; if not found, `!isActive`, or `isLocked`, throw `NotFoundException` (`404`).
  - For `HOURLY`: require `hourlyPrice > 0`; calculate duration hours (`calculateDurationHours(window.startTime, window.endTime)`); reject if duration `< location.minHours` with `BadRequestException`; `durationUnits = Math.ceil(durationHours)`; `unitPrice = Number(location.hourlyPrice)`.
  - For `NIGHTLY`: require `Number(location.nightlyPrice ?? location.price) > 0`; `durationUnits = getDateRange(window.startDate, window.endDate).length`; `unitPrice = Number(location.nightlyPrice ?? location.price)`.
  - `estimatedTotal = unitPrice * durationUnits * roomCount`; `depositAmount = Math.round(estimatedTotal * 0.15)`.
  - Pass loaded `location` into `bookingRepository.getAvailableRooms(locationId, window, location)` to avoid a duplicate DB lookup.
- **Rationale**: Reuses existing `resolveBookingWindow`, `calculateDurationHours`, `getDateRange`, and `BookingRepository.getAvailableRooms` Sweep-Line concurrency logic without duplicating inventory math (Constitution V).
- **Alternatives Considered**:
  - Calling `PaymentPricingService.calculateLocationAmount` directly: `PaymentPricingService` returns only `0.15 * total` without `unitPrice`/`durationUnits`/`estimatedTotal`, and does not enforce `minHours`. Computing `unitPrice`, `durationUnits`, `estimatedTotal`, and `depositAmount = Math.round(estimatedTotal * 0.15)` in `BookingService` (or a small shared helper) keeps both `estimatedTotal` and `depositAmount` consistent.
