# API Contracts — UC-03 Location Discovery, Availability Check & Favourites

**Feature**: `003-uc03-location-discovery` | **Date**: 2026-12-18

---

## 1. `GET /locations` (`UC-03.1` & `UC-03.5`)

- **Auth**: `@Public()` (reads optional `@User('id')`). **MUST** reject with `401 Unauthorized` when `isFavourite=true` and user is unauthenticated.
- **Query Params**:
  - `page` (int >= 1), `limit` (int >= 1)
  - `keyword` (optional string — accent-insensitive match on `location.name` OR `address.normalFullAddress`)
  - `locationTypeId` (optional int >= 1)
  - `guestCount` (optional int >= 1)
  - `minPrice`, `maxPrice`, `minArea`, `maxArea` (optional int >= 0)
  - `serviceIds` (optional `number[]` or comma-separated ints — matches locations having `ALL` active selected amenities)
  - `startDate`, `endDate` (optional ISO date strings — retained for backward DTO compatibility; ignored by list search per `Q-01`)
  - `lat`, `lng`, `radiusKm` (optional numbers — `lat` and `lng` must be paired, `radiusKm` requires `lat`+`lng` and defaults to `10` km when omitted; Haversine filter)
  - `sortBy` (`'price' | 'area' | 'averageRating' | 'createdAt'`), `sortOrder` (`'ASC' | 'DESC'`)
  - `isFavourite` (optional boolean)
- **Visibility Rule**:
  - When `isFavourite !== true`: returns ONLY `isActive = true AND isLocked = false`.
  - When `isFavourite === true` (authenticated): returns user's saved favourite locations including inactive/locked ones with `isActive` and `isLocked` flags (`Q-02`).
- **Response `200 OK`**:
```json
{
  "data": [
    {
      "id": 1,
      "name": "Homestay Hồ Tây",
      "description": "...",
      "price": 800000,
      "priceUnit": "VND",
      "area": 45,
      "maxGuestCount": 4,
      "averageRating": 4.8,
      "isFavourite": true,
      "isActive": true,
      "isLocked": false,
      "address": { "id": 1, "fullAddress": "...", "lat": 21.05, "lng": 105.82 },
      "type": { "id": 1, "name": "Homestay", "code": "HOMESTAY", "typeUnit": "phòng" },
      "thumbnailMedia": { "id": 10, "type": "IMAGE", "url": "https://..." }
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
}
```
- **Errors**: `400 Bad Request` (invalid DTO or `minPrice > maxPrice` / `minArea > maxArea` / incomplete geo params), `401 Unauthorized` (`isFavourite=true` without valid user session).

---

## 2. `GET /locations/:id` (`UC-03.2`)

- **Auth**: `@Public()` (optional `@User('id')` for `isFavourite`)
- **Path Param**: `id` (positive int)
- **Response `200 OK`** (only when `isActive = true AND isLocked = false`):
```json
{
  "id": 1,
  "name": "Homestay Hồ Tây",
  "description": "...",
  "price": 800000,
  "hourlyPrice": 150000,
  "nightlyPrice": 800000,
  "minHours": 2,
  "bufferMinutes": 30,
  "quantity": 5,
  "priceUnit": "VND",
  "area": 45,
  "maxGuestCount": 4,
  "averageRating": 4.8,
  "isFavourite": false,
  "isActive": true,
  "isLocked": false,
  "createdAt": "2026-12-01T00:00:00.000Z",
  "owner": {
    "id": 12,
    "fullName": "Nguyen Van A",
    "phoneNumber": "0901234567",
    "avatarUrl": null
  },
  "address": { "id": 1, "fullAddress": "...", "lat": 21.05, "lng": 105.82 },
  "type": { "id": 1, "name": "Homestay", "code": "HOMESTAY", "typeUnit": "phòng", "canHaveMultiRoom": true },
  "media": [{ "id": 10, "type": "IMAGE", "url": "https://...", "displayOrder": 1 }],
  "services": [{ "name": "Wifi", "isFree": true, "isActive": true }]
}
```
- **Errors**: `400 Bad Request` (`id <= 0` or non-int), `404 Not Found` (missing, `isActive = false`, or `isLocked = true`).

---

## 3. `GET /locations/:id/related` (`UC-03.2`)

- **Auth**: `@Public()` (optional `@User('id')`)
- **Response `200 OK`**: Same `GetLocationsResponseDto` shape (returning up to `3` related locations with `meta.limit = 3`); source location must exist and be active + unlocked (`404` otherwise), and all returned related locations must satisfy `isActive = true AND isLocked = false`.
- **Errors**: `400 Bad Request`, `404 Not Found`.

---

## 4. `GET /booking/available-rooms` (`UC-03.3`)

- **Auth**: `@Public()`
- **Query Params**:
  - `locationId` (int >= 1, required)
  - `bookingType` (`'NIGHTLY' | 'HOURLY'`, default `'NIGHTLY'`)
  - `startDate`, `endDate` (required when `NIGHTLY`)
  - `startTime`, `endTime` (required when `HOURLY`)
  - `roomCount` (optional int >= 1, default `1`)
- **Validation Rules**:
  - Location must exist, `isActive = true`, `isLocked = false` (`404` otherwise).
  - `NIGHTLY`: `startDate` must not be before today's calendar date; `endDate > startDate`; effective nightly price (`nightlyPrice`, or `price` when `hourlyPrice` is not set either) must be `> 0`. A place with only `hourlyPrice` is not rented by the night: `400`.
  - `HOURLY`: `startTime` must not be in the past (`startTime >= now`); `endTime > startTime`; `hourlyPrice > 0`; duration `>= location.minHours`.
- **Response `200 OK`**:
```json
{
  "availableRooms": 3,
  "bookingType": "HOURLY",
  "unitPrice": 150000,
  "durationUnits": 3,
  "roomCount": 2,
  "estimatedTotal": 900000,
  "depositAmount": 135000
}
```
- **Errors**: `400 Bad Request` (past/inverted range, `< minHours`, unsupported pricing mode, invalid `roomCount`), `404 Not Found` (missing, inactive, or locked location).

---

## 5. `POST /locations/:id/toggle-favourite` (`UC-03.4`)

- **Auth**: Authenticated user required (`401 Unauthorized` if missing/invalid/blacklisted JWT).
- **Behavior**:
  - If `(userId, locationId)` already exists in `tb_location_favourite`, deletes it and returns `{ "isFavourite": false }` (works even if location later became inactive/locked per `Q-02`).
  - If not yet saved, requires location to exist with `isActive = true AND isLocked = false` (`404 Not Found` otherwise), saves it, and returns `{ "isFavourite": true }`.
- **Errors**: `400 Bad Request` (`id <= 0`), `401 Unauthorized`, `404 Not Found`.
