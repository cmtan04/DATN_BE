# Feature Specification: UC-03 Location Discovery, Availability Check & Favourites

**Feature Branch**: `003-uc03-location-discovery`

**Created**: 2026-12-18

**Status**: Draft

**Input**: User description: "Triển khai và nghiệm thu nhóm UC-03 (`UC-03.1`–`UC-03.5`: Tìm kiếm & lọc địa điểm, Xem chi tiết địa điểm, Kiểm tra lịch phòng trống theo giờ/đêm, Lưu/bỏ lưu địa điểm yêu thích, Xem danh sách địa điểm yêu thích) cho `be-datn` theo SRS Tuần 4 §4.3, `docs/usecase-audit.md` và `docs/gap-analysis.md` (`BE-05`, `BE-14` visibility lock)."

## Clarifications

### Session 2026-12-18

- Q: Khi tìm kiếm địa điểm công khai kèm danh sách tiện ích (`serviceIds`) và khoảng ngày (`startDate` / `endDate`), hệ thống nên lọc theo ngữ nghĩa nào? → A: Option C — Tiện ích khớp đủ tất cả (`ALL` selected `serviceIds`); không lọc tồn phòng theo `startDate`/`endDate` ở bước tìm kiếm danh sách (chỉ kiểm tra phòng trống tại màn chi tiết `UC-03.3`).
- Q: Khi một địa điểm đã được lưu vào danh sách yêu thích trước đó bị chủ cơ sở tạm ngừng (`isActive = false`) hoặc bị Quản trị viên khóa (`isLocked = true`), danh sách địa điểm yêu thích của khách hàng nên xử lý như thế nào? → A: Option B — Vẫn trả về trong danh sách yêu thích kèm cờ trạng thái `isActive` / `isLocked` để giao diện hiển thị nhãn "Hiện không khả dụng" và cho phép người dùng bỏ lưu.
- Q: Khi kiểm tra lịch phòng trống (`UC-03.3`), phần ước tính chi phí trả về nên tính theo số phòng nào và bao gồm những trường giá trị gì? → A: Option A — Nhận tùy chọn `roomCount` (mặc định `1`), trả về đơn giá áp dụng (`unitPrice`), số đơn vị thời gian (`durationUnits`), tổng chi phí tạm tính (`estimatedTotal`) cho `roomCount` phòng và tiền cọc 15% (`depositAmount`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Search and Filter Available Locations (Priority: P1)

Guests and signed-in customers can search and filter public StayHub locations using keywords, map coordinates and radius, price range, area range, guest capacity, location type, and amenities, with sorting and pagination. Only active and unlocked locations appear in public discovery results.

**Why this priority**: Public discovery is the primary entry point for customers looking for spaces to book across Web and Mobile; inaccurate visibility, missing name matching, or missing amenity filters directly break search relevance and expose unavailable listings.

**Independent Test**: Can be fully tested by creating active, inactive, and administrator-locked locations with varied names, addresses, types, amenities, prices, areas, and coordinates, then querying public search with individual and combined filters and verifying matching paginated results and empty-result behavior.

**Acceptance Scenarios**:

1. **Given** active unlocked locations alongside inactive and administrator-locked locations, **When** a guest or signed-in customer searches public locations without a favourite-only filter, **Then** only active and unlocked locations are returned, sorted and paginated with summary details (thumbnail, address, pricing, rating, and personal favourite flag when signed in).
2. **Given** locations whose names or addresses contain Vietnamese accented text, **When** a customer searches by an accent-insensitive keyword matching either the location name or the address, **Then** matching active unlocked locations are returned.
3. **Given** customers filtering by amenities (`serviceIds`), **When** public search runs, **Then** only active unlocked locations that include all selected amenities (`ALL` match) are returned; date-range availability checking is performed on the location detail availability check (`UC-03.3`) rather than filtering the public search list by `startDate`/`endDate`.
4. **Given** valid search criteria that match no active unlocked locations, **When** a customer executes search, **Then** the system returns an empty result list with zero total count rather than an error.

---

### User Story 2 - View Location Details and Related Locations (Priority: P1)

Guests and signed-in customers can open a specific location to view its full descriptive, pricing, capacity, media, amenity, host summary, rating, favourite status, and related location recommendations, while missing, inactive, or administrator-locked locations are rejected as unavailable.

**Why this priority**: Customers must see complete pricing rules, room capacity, and host contact context before checking availability or booking, and must never view or proceed on deactivated or locked properties.

**Independent Test**: Can be fully tested by requesting details and related listings for an active unlocked location (as guest and as signed-in customer) and requesting a non-existent, inactive, or locked location to verify complete field output and unavailable rejection.

**Acceptance Scenarios**:

1. **Given** an active and unlocked location with address, type, media gallery, amenities, room quantity, hourly/nightly pricing, minimum hours, buffer time, and host info, **When** a guest or signed-in customer views its details, **Then** all of those fields are returned accurately along with its current favourite status for the signed-in customer.
2. **Given** an active and unlocked location, **When** related locations are requested, **Then** only other active and unlocked locations (prioritizing same type or nearby area) are returned.
3. **Given** a non-existent, inactive, or administrator-locked location, **When** a customer requests its details or related locations, **Then** the system rejects the request as not found / unavailable rather than returning empty or partial data.

---

### User Story 3 - Check Room Availability and Estimated Cost (Priority: P1)

From an active, unlocked location, customers can check real-time remaining rooms and an estimated booking cost for either hourly or nightly rental across a chosen time window, accounting for concurrent holds and confirmed bookings plus buffer periods.

**Why this priority**: Customers need accurate, real-time room counts and transparent price estimates before initiating a reservation hold, preventing wasted checkout attempts and invalid past-time checks.

**Independent Test**: Can be fully tested by checking hourly and nightly availability on locations with known room counts, buffer rules, active holds/bookings, and pricing modes, as well as submitting past, inverted, unsupported-mode, or sold-out time windows.

**Acceptance Scenarios**:

1. **Given** an active unlocked location supporting the selected rental mode (hourly or nightly) and a valid future time range with optional `roomCount` (defaulting to `1`), **When** a customer checks availability, **Then** the system subtracts overlapping active holds and confirmed bookings (including configured buffer time) and returns the accurate remaining room count along with the applied `unitPrice`, `durationUnits`, `estimatedTotal` for `roomCount` rooms, and 15% `depositAmount` (rounded to the nearest VND integer).
2. **Given** a time range where end is not after start, where start lies in the past, or where the location does not support the requested rental mode, **When** a customer checks availability, **Then** the system rejects the request with a validation error explaining the invalid range or unsupported rental mode.
3. **Given** an inactive, administrator-locked, or missing location, **When** a customer checks availability, **Then** the system rejects the request as unavailable (not found).
4. **Given** a valid future time range where all rooms are already held or booked, **When** a customer checks availability, **Then** the system succeeds with zero available rooms (`availableRooms = 0`).

---

### User Story 4 - Save or Remove Favourite Location (Priority: P2)

Signed-in customers can toggle a location in or out of their personal favourites list so they can quickly revisit preferred stays.

**Why this priority**: Favourites improve repeat discovery and conversion while enforcing strict authentication and listing-availability boundaries.

**Independent Test**: Can be fully tested by toggling favourite twice on an active unlocked location with an authenticated customer (verifying `true` then `false`), attempting as an unauthenticated guest (rejected as unauthorized), and attempting on a missing/inactive/locked location (rejected as not found).

**Acceptance Scenarios**:

1. **Given** an authenticated customer and an active unlocked location not yet in their favourites, **When** the customer toggles favourite, **Then** the location is saved to their favourites and the response reflects `isFavourite = true`.
2. **Given** an authenticated customer and a location already in their favourites (even if it later became inactive or administrator-locked), **When** the customer toggles favourite again, **Then** the location is removed from their favourites and the response reflects `isFavourite = false`.
3. **Given** an unauthenticated visitor, a non-existent location, or an inactive/locked location not currently in the customer's favourites, **When** toggling favourite is attempted, **Then** unauthenticated requests are rejected as unauthorized and missing or unavailable locations are rejected as not found.

---

### User Story 5 - View Saved Favourite Locations (Priority: P2)

Signed-in customers can retrieve a paginated list of their saved favourite locations, while unauthenticated access to personal favourites is denied.

**Why this priority**: Personal favourite lists are private user data and must require authentication rather than returning an empty public response, while keeping client UIs consistent when saved listings change status.

**Independent Test**: Can be fully tested by saving multiple locations under a customer account and retrieving the favourites list with pagination, checking empty-list behavior for a customer with zero favourites, and verifying unauthenticated requests are rejected as unauthorized.

**Acceptance Scenarios**:

1. **Given** an authenticated customer with saved favourite locations, **When** the customer requests their favourites list, **Then** their saved locations are returned paginated with `isFavourite = true` and explicit availability status flags (`isActive`, `isLocked`) so any saved location that later became inactive or locked remains visible as unavailable and can still be unfavourited.
2. **Given** an authenticated customer with no saved favourites, **When** the customer requests their favourites list, **Then** an empty paginated list is returned.
3. **Given** an unauthenticated visitor, **When** the visitor requests the favourites list, **Then** the system rejects the request as unauthorized rather than returning an empty list.

---

### Edge Cases

- What happens when a location has `isActive = false` or `isLocked = true`? It must be excluded from public search (when not querying personal favourites) and related listings, rejected on detail and availability checks, and rejected when adding a new favourite; however, previously saved favourites remain visible in the authenticated customer's favourites list with `isActive` and `isLocked` flags so they can be identified as unavailable and unfavourited.
- What happens when `lat`, `lng`, and `radiusKm` are partially provided (e.g., `lat` without `lng`)? Partial coordinates or `radiusKm` without `lat`+`lng` are rejected with a validation error; geographic filtering is applied when both `lat` and `lng` are provided (defaulting `radiusKm` to `10` km when omitted).
- What happens when `minPrice > maxPrice` or `minArea > maxArea`? Validation rejects contradictory numeric filter ranges before executing search.
- What happens when an hourly availability check violates the location's configured minimum rental duration (`minHours`) or a nightly check spans multiple nights? Hourly pricing calculates duration rounded up to whole hours (`ceil`), strictly rejects durations below `minHours`, and uses `hourlyPrice`; nightly pricing calculates across the exact number of nights.
- What happens when concurrent holds expire before cleanup finishes? Only holds that are still active (not cancelled and not expired past the hold window) or confirmed/checked-in bookings count against available room capacity.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST exclude locations that are inactive (`isActive = false`) or administrator-locked (`isLocked = true`) from all public location discovery searches and related-location recommendations.
- **FR-002**: System MUST allow public location search to match `keyword` accent-insensitively against both location name and normalized full address, and support filtering by location type, guest capacity, price range, area range, geographic radius (`lat`, `lng`, `radiusKm`), and amenities (`serviceIds` matching `ALL` selected active amenities), plus sorting and pagination (leaving room availability filtering strictly to `UC-03.3` rather than filtering search results by `startDate`/`endDate`).
- **FR-003**: System MUST return complete public location details for active, unlocked locations—including `quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`, `isActive`, `isLocked`, host/owner summary (`id`, `fullName`, `phoneNumber`, `avatarUrl`), media gallery, amenities, address, type, average rating, and `isFavourite`—and MUST return not found when the location does not exist, is inactive, or is administrator-locked.
- **FR-004**: System MUST evaluate room availability for both hourly and nightly modes on active, unlocked locations using concurrent active bookings/holds and buffer times, reject unsupported rental modes, reject inverted (`end <= start`), past, or sub-`minHours` hourly time ranges, round hourly duration up to whole hours (`ceil`) when computing `durationUnits`, return `availableRooms = 0` when sold out, accept an optional `roomCount` (default `1`), and return `unitPrice`, `durationUnits`, `estimatedTotal` for `roomCount` rooms, and 15% `depositAmount` (rounded to the nearest VND integer).
- **FR-005**: System MUST require an authenticated user session to toggle a favourite location or retrieve personal favourite locations, rejecting unauthenticated requests for favourites as unauthorized (including public list calls filtered by `isFavourite = true`).
- **FR-006**: System MUST validate location existence and availability when adding a new favourite (allowing removal if already saved even when inactive or locked), persist add/remove idempotently per `(userId, locationId)`, and include previously saved inactive/locked locations in the authenticated customer's favourites list with explicit `isActive` and `isLocked` flags.
- **FR-007**: System MUST track administrator lock state (`isLocked`) on locations persistently so both UC-03 public visibility and future UC-10 moderation share a single source of truth.

### Key Entities *(include if feature involves data)*

- **Location**: A bookable property/space belonging to an owner, holding name, description, base price, hourly/nightly prices, minimum hours, buffer minutes, room quantity, guest capacity, active flag (`isActive`), administrator lock flag (`isLocked`), and average rating.
- **Location Address**: Geographic metadata (full address, normalized accent-free address, province, district, region, latitude, longitude) associated with a location.
- **Location Type**: Categorization of the space (name, code, unit, multi-room support flag).
- **Service / Amenity**: Amenity offered at a location (name, icon, free/paid metadata, active status).
- **Location Media**: Ordered images or videos attached to a location (`IMAGE` / `VIDEO`, URL, display order).
- **Location Favourite**: Association linking a user account and a saved location.
- **Room Availability & Booking Window**: Daily/hourly slot occupancy derived from active holds and confirmed/checked-in reservations used to compute remaining concurrent room capacity.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of inactive or administrator-locked locations are excluded from public location search (non-favourite mode), related-location suggestions, public detail retrieval, and availability checks, while remaining marked with `isActive` / `isLocked` inside an authenticated customer's personal favourites list.
- **SC-002**: Public location search returns matching active unlocked locations by either location name or address (including accent-insensitive Vietnamese queries) as well as combined `ALL`-matching amenity, geographic, capacity, and price filters in a single request.
- **SC-003**: Availability checks accurately reflect remaining room count (to 0 when sold out) plus `unitPrice`, `durationUnits`, `estimatedTotal`, and 15% `depositAmount` (for optional `roomCount`, defaulting to `1`) in both hourly and nightly modes while rejecting 100% of past, inverted, or mode-unsupported queries.
- **SC-004**: 100% of unauthenticated favourite toggles and favourite-list queries are rejected as unauthorized, while authenticated favourite toggles persist and reflect immediately in subsequent list and detail queries.

## Assumptions

- Public location search and detail viewing remain accessible to unauthenticated guests as well as authenticated customers (and authenticated non-blocked users).
- Existing 15% deposit pricing rules and Sweep-Line concurrency logic already present in the booking domain remain the calculation baseline for availability and cost estimation.
- Full Admin lock/unlock management endpoints and lock reason workflows belong to UC-10 (`BE-14`), while UC-03 introduces and enforces the `isLocked` visibility flag on locations.

## Decision log

| ID | Type | Content | Decision / Assumption | Status | Source | Impact |
|---|---|---|---|---|---|---|
| Q-01 | GAP | Multi-amenity (`serviceIds`) matching (`ALL` vs `ANY`) and date-range (`startDate`/`endDate`) search availability semantics | Option C: Match `ALL` selected `serviceIds`; do not filter list search by `startDate`/`endDate` availability (keep availability checking in `UC-03.3`) | RESOLVED | User (Clarify `Q-01`) | FR-002, US1, SC-002 |
| Q-02 | GAP | Visibility of saved favourites when a location later becomes inactive or admin-locked | Option B: Keep saved inactive/locked favourites visible in personal favourites list with `isActive` / `isLocked` flags so UI shows unavailable status and allows unfavouriting | RESOLVED | User (Clarify `Q-02`) | FR-006, US4, US5, SC-001 |
| Q-03 | GAP | Availability check cost estimate room count & breakdown (total vs total + 15% deposit) | Option A: Accept optional `roomCount` (default `1`), return `unitPrice`, `durationUnits`, `estimatedTotal` for `roomCount` rooms, and 15% `depositAmount` (rounded VND integer) | RESOLVED | User (Clarify `Q-03`) | FR-004, US3, SC-003 |
