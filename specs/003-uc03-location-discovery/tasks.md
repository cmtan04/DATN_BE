---

description: "Actionable, dependency-ordered task list for UC-03 Location Discovery, Availability Check & Favourites in be-datn"
---

# Tasks: UC-03 Location Discovery, Availability Check & Favourites

**Input**: Design documents from `specs/003-uc03-location-discovery/`
**Prerequisites**: [plan.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/plan.md), [spec.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/spec.md), [research.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/research.md), [data-model.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/data-model.md), [uc03-location-discovery.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/contracts/uc03-location-discovery.md)

**Tests**: Unit tests (`*.spec.ts`) and E2E tests (`test/uc03-location-discovery.e2e-spec.ts`, `test/uc03-live-db.e2e-spec.ts`) are REQUIRED per `docs/task.md` (`PASS` definition + Test Retention Override) and `constitution.md` Principle V.

**Organization**: Tasks are grouped by user story (`US1`–`US5`) to enable independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Maps task to User Story (`US1`..`US5`)
- Exact file paths and `data-model.md` entity/DTO field citations are included where applicable.

---

## Phase 1: Setup & Schema Migration

**Purpose**: Introduce persistent `isLocked` flag on `TBLocation` via versioned TypeORM migration (Constitution IV).

- [X] T001 Add `TBLocation.isLocked` (`boolean`, non-null, default `false` per [data-model.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/data-model.md) `TBLocation.isLocked`) to `src/entities/location/location.entity.ts`
- [X] T002 Create reversible TypeORM migration `AddLocationIsLocked1797552000000` adding `tb_location.isLocked` (`TBLocation.isLocked` per `data-model.md`) in `src/migrations/1797552000000-uc03-location-is-locked.ts`

---

## Phase 2: Foundational DTOs & Shared Contracts

**Purpose**: Update request/response DTO shapes and validation rules needed across `US1`–`US5`.

- [X] T003 [P] Update `GetLocationsQueryDto` (`GetLocationsQueryDto.page`, `GetLocationsQueryDto.limit`, `GetLocationsQueryDto.serviceIds`, `GetLocationsQueryDto.startDate`, `GetLocationsQueryDto.endDate`, `GetLocationsQueryDto.isFavourite`, `GetLocationsQueryDto.keyword`, `GetLocationsQueryDto.minPrice`, `GetLocationsQueryDto.maxPrice`, `GetLocationsQueryDto.minArea`, `GetLocationsQueryDto.maxArea`, `GetLocationsQueryDto.lat`, `GetLocationsQueryDto.lng`, `GetLocationsQueryDto.radiusKm` per `data-model.md`), convert response DTOs from `interface` to `class` and update `LocationDto` (`LocationDto.isActive`, `LocationDto.isLocked` per `data-model.md`), `GetLocationOwnerResponseDto` (`GetLocationOwnerResponseDto.id`, `GetLocationOwnerResponseDto.fullName`, `GetLocationOwnerResponseDto.phoneNumber`, `GetLocationOwnerResponseDto.avatarUrl` per `data-model.md`), and `GetLocationDetailResponseDto` (`GetLocationDetailResponseDto.quantity`, `GetLocationDetailResponseDto.hourlyPrice`, `GetLocationDetailResponseDto.nightlyPrice`, `GetLocationDetailResponseDto.minHours`, `GetLocationDetailResponseDto.bufferMinutes`, `GetLocationDetailResponseDto.isActive`, `GetLocationDetailResponseDto.isLocked`, `GetLocationDetailResponseDto.owner` per `data-model.md`) with Swagger `@ApiProperty` / `@ApiPropertyOptional` decorators in `src/dtos/location/getLocations.dto.ts`
- [X] T004 [P] Update `GetAvailableRoomsRequestDto` (`GetAvailableRoomsRequestDto.locationId`, `GetAvailableRoomsRequestDto.bookingType`, `GetAvailableRoomsRequestDto.startDate`, `GetAvailableRoomsRequestDto.endDate`, `GetAvailableRoomsRequestDto.startTime`, `GetAvailableRoomsRequestDto.endTime`, `GetAvailableRoomsRequestDto.roomCount` per `data-model.md`) and `GetAvailableRoomsResponseDto` (`GetAvailableRoomsResponseDto.availableRooms`, `GetAvailableRoomsResponseDto.bookingType`, `GetAvailableRoomsResponseDto.unitPrice`, `GetAvailableRoomsResponseDto.durationUnits`, `GetAvailableRoomsResponseDto.roomCount`, `GetAvailableRoomsResponseDto.estimatedTotal`, `GetAvailableRoomsResponseDto.depositAmount` per `data-model.md`) with Swagger `@ApiProperty` / `@ApiPropertyOptional` decorators in `src/dtos/booking.dto.ts`

**Checkpoint**: Entity, migration, and DTO contracts are in place — User Stories `US1`–`US5` can proceed cleanly.

---

## Phase 3: User Story 1 - Search and Filter Available Locations (Priority: P1) 🎯 MVP

**Goal**: Public discovery excludes inactive/locked locations, matches `keyword` accent-insensitively on both `location.name` and `address.normalFullAddress`, filters by `ALL` selected `serviceIds`, validates numeric/geo filter bounds, and exposes `isActive`/`isLocked` on `LocationDto`.

**Independent Test**: Run `npx jest src/repositories/location.repository.spec.ts src/services/location.service.spec.ts --runInBand` verifying visibility, dual-field Vietnamese keyword matching, `ALL`-matching `serviceIds`, range/geo error checks, and empty result pagination.

- [X] T005 [P] [US1] Write failing unit tests for public search (`isActive`/`isLocked` exclusion, name+address keyword, `serviceIds` `ALL` subquery, `isActive`/`isLocked` DTO mapping, range/geo validation) in `src/repositories/location.repository.spec.ts` and `src/services/location.service.spec.ts`
- [X] T006 [US1] Update `LocationRepository.baseQueryBuilder`, `LocationRepository.getLocations`, and `LocationRepository.getAdminLocations` in `src/repositories/location.repository.ts` to filter `TBLocation.isActive = true AND TBLocation.isLocked = false` (per `data-model.md`) for public queries (`ownerId === undefined && filter.isFavourite !== true`), match `GetLocationsQueryDto.keyword` against both `location.name` (with `đ`->`d` folding) and `address.normalFullAddress`, deduplicate and apply `GetLocationsQueryDto.serviceIds` `ALL`-match `HAVING COUNT(DISTINCT ls.serviceId)` subquery, confirm `GetLocationsQueryDto.startDate` and `GetLocationsQueryDto.endDate` do NOT filter list queries (`Q-01` per `data-model.md`), and select/map `TBLocation.isActive` (`LocationDto.isActive`) & `TBLocation.isLocked` (`LocationDto.isLocked`) per `data-model.md` (including `AdminLocationItemDto` via `getAdminLocations` so `npm run build` compiles cleanly)
- [X] T007 [US1] Update `LocationService.getLocations` in `src/services/location.service.ts` to validate contradictory bounds (`GetLocationsQueryDto.minPrice > GetLocationsQueryDto.maxPrice`, `GetLocationsQueryDto.minArea > GetLocationsQueryDto.maxArea`) and incomplete geographic radius inputs (`GetLocationsQueryDto.lat`, `GetLocationsQueryDto.lng`, `GetLocationsQueryDto.radiusKm`, defaulting `radiusKm` to `10` when `lat`+`lng` are provided without `radiusKm` per `data-model.md`) before querying `LocationRepository`, and add Swagger `@ApiOperation`/`@ApiResponse` (`200`/`400`/`401`) on `GET /locations` in `src/controllers/location.controller.ts`

**Checkpoint**: `UC-03.1` unit tests pass independently.

---

## Phase 4: User Story 2 - View Location Details and Related Locations (Priority: P1)

**Goal**: Return complete active/unlocked location details (including `quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`, `isActive`, `isLocked`, and `owner`) and active/unlocked related locations, while returning `404 NotFoundException` when missing, inactive, or locked.

**Independent Test**: Run `npx jest src/repositories/location.repository.spec.ts src/services/location.service.spec.ts --runInBand` verifying full detail payload and `404` rejection on missing/inactive/locked locations.

- [X] T008 [P] [US2] Add failing unit tests for `getLocationDetail` & `getRelatedLocations` (complete `GetLocationDetailResponseDto` fields, `owner`, `404` on missing/inactive/locked, related exclusion of inactive/locked) in `src/repositories/location.repository.spec.ts` and `src/services/location.service.spec.ts`
- [X] T009 [US2] Update `LocationRepository.getLocationOwner`, `LocationRepository.getLocationDetail`, and `LocationRepository.findRelatedLocations` in `src/repositories/location.repository.ts` to enforce `TBLocation.isActive = true AND TBLocation.isLocked = false` (per `data-model.md`), return `null` when unavailable, include `GetLocationDetailResponseDto.quantity`, `GetLocationDetailResponseDto.hourlyPrice`, `GetLocationDetailResponseDto.nightlyPrice`, `GetLocationDetailResponseDto.minHours`, `GetLocationDetailResponseDto.bufferMinutes`, `GetLocationDetailResponseDto.isActive`, `GetLocationDetailResponseDto.isLocked`, and `GetLocationDetailResponseDto.owner` (`GetLocationOwnerResponseDto.id`, `fullName`, `phoneNumber`, `avatarUrl` per `data-model.md`), map `LocationDto.isActive` & `LocationDto.isLocked` (`per data-model.md`) on related rows, normalize `meta.limit` to `3`, and exclude inactive/locked candidates from related results
- [X] T010 [US2] Update `LocationService.getLocationDetail` and `LocationService.getRelatedLocations` in `src/services/location.service.ts` (and `src/controllers/location.controller.ts` return types + Swagger `@ApiOperation`/`@ApiResponse` decorators) to throw `NotFoundException` (`404`) when the requested location is missing, inactive, or locked

**Checkpoint**: `UC-03.2` unit tests pass independently alongside `UC-03.1`.

---

## Phase 5: User Story 3 - Check Room Availability and Estimated Cost (Priority: P1)

**Goal**: Validate location visibility/active status, mode pricing, `minHours`, and future time range on `GET /booking/available-rooms`, reuse Sweep-Line `getAvailableRooms`, and compute `unitPrice`, `durationUnits`, `estimatedTotal`, and `depositAmount` (15%) for `roomCount` (default `1`).

**Independent Test**: Run `npx jest src/services/booking.service.spec.ts --runInBand` verifying `HOURLY` and `NIGHTLY` availability, sold-out `0`, past range `400`, `< minHours` `400`, unsupported mode `400`, unavailable/locked location `404`, and `roomCount` + `15%` deposit calculations.

- [X] T011 [P] [US3] Write failing unit tests for `BookingService.getAvailableRooms` (`HOURLY`/`NIGHTLY` cost + 15% deposit with `roomCount`, past `startTime`/`startDate`, `end <= start`, `< minHours`, missing mode price, sold-out `0`, inactive/locked `404`) in `src/services/booking.service.spec.ts`
- [X] T012 [US3] Add `BookingRepository.findLocationForAvailability` in `src/repositories/booking.repository.ts` (preserving `controllers -> services -> repositories -> entities`), update `BookingService.getAvailableRooms` in `src/services/booking.service.ts` to validate `GetAvailableRoomsRequestDto.locationId`, `bookingType`, `startDate`, `endDate`, `startTime`, `endTime`, and `roomCount` (per `data-model.md`), load `TBLocation` (`id, isActive, isLocked, quantity, price, hourlyPrice, nightlyPrice, minHours, bufferMinutes`, checking `TBLocation.isActive` & `TBLocation.isLocked` per `data-model.md`) via `BookingRepository.findLocationForAvailability`, reject missing/inactive/locked with `NotFoundException`, reject past ranges (`startTime < now` or `formatDateString(window.startDate) < formatDateString(new Date())`) and unsupported modes / `< minHours` with `BadRequestException`, reuse `BookingRepository.getAvailableRooms`, return `GetAvailableRoomsResponseDto` (`GetAvailableRoomsResponseDto.availableRooms`, `bookingType`, `unitPrice`, `durationUnits`, `roomCount`, `estimatedTotal`, `depositAmount` per `data-model.md`), and add Swagger `@ApiOperation`/`@ApiResponse` (`200`/`400`/`404`) on `GET /booking/available-rooms` in `src/controllers/booking.controller.ts`

**Checkpoint**: `UC-03.3` unit tests pass independently.

---

## Phase 6: User Stories 4 & 5 - Save/Remove Favourite & View Favourites List (Priority: P2)

**Goal**: Enforce `401 Unauthorized` when unauthenticated requests query `GET /locations?isFavourite=true`, preserve saved inactive/locked locations in personal favourites with `isActive`/`isLocked` flags (`Q-02`), and allow removing saved unavailable favourites while rejecting new favourites on missing/inactive/locked locations.

**Independent Test**: Run `npx jest src/services/location.service.spec.ts src/repositories/location.repository.spec.ts --runInBand` verifying `401` guest rejection on `isFavourite=true`, saved inactive/locked visibility with flags, unfavouriting unavailable locations, and `404` when adding unavailable locations.

- [X] T013 [P] [US4] [US5] Add failing unit tests for `isFavourite=true` `401` guest guard, saved inactive/locked retention (`Q-02`), and `toggleFavouriteLocation` (add active/unlocked `true`, remove active or unavailable `false`, add unavailable `404`) in `src/services/location.service.spec.ts` and `src/repositories/location.repository.spec.ts`
- [X] T014 [US5] Enforce `UnauthorizedException` (`401`) in `LocationService.getLocations` (`src/services/location.service.ts`) when `GetLocationsQueryDto.isFavourite === true` (per `data-model.md`) and `userId === undefined`, while ensuring `LocationRepository.baseQueryBuilder` (`src/repositories/location.repository.ts`) keeps saved inactive/locked favourites visible with `LocationDto.isActive` & `LocationDto.isLocked` (`TBLocation.isLocked` per `data-model.md`)
- [X] T015 [US4] Update `LocationRepository.toggleFavouriteLocation` / `locationExists` (`src/repositories/location.repository.ts`) and `LocationService.toggleFavouriteLocation` (`src/services/location.service.ts`) so existing favourites can always be removed even if inactive/locked, whereas adding a new favourite requires `TBLocation.isActive = true AND TBLocation.isLocked = false` (per `data-model.md`; `404` otherwise), and add Swagger `@ApiOperation`/`@ApiResponse` (`200`/`400`/`401`/`404`) on `POST /locations/:id/toggle-favourite` in `src/controllers/location.controller.ts`

**Checkpoint**: All 5 UC-03 user stories (`UC-03.1`–`UC-03.5`) pass unit verification.

---

## Phase 7: E2E Verification, Live DB & Polish

**Purpose**: Verify full HTTP + DTO + DB behavior via mocked E2E and isolated live MySQL E2E (`LIVE_E2E=1`), update audit/task docs, and satisfy all repository quality gates.

- [X] T016 [P] Create mocked E2E suite covering `UC-03.1`–`UC-03.5` (including DTO `ValidationPipe`, `401` `isFavourite=true`, `404` locked/inactive detail & availability, `400` past/minHours/range, `200` search/detail/availability/toggle) in `test/uc03-location-discovery.e2e-spec.ts`
- [X] T017 Create live full-stack MySQL E2E suite running migrations (`1797552000000-uc03-location-is-locked.ts`), creating disposable `e2e-*` accounts + locations/services/bookings, exercising `GET /locations`, `GET /locations/:id`, `GET /locations/:id/related`, `GET /booking/available-rooms`, and `POST /locations/:id/toggle-favourite` over real HTTP, and dropping the temporary schema in `test/uc03-live-db.e2e-spec.ts`
- [X] T018 Run full verification gates (`npm run build`, `npm run lint`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, and `LIVE_E2E=1` `test/uc03-live-db.e2e-spec.ts`) in `d:\DATN\CODE\be-datn`
- [X] T019 Update `docs/usecase-audit.md` (`UC-03.1`–`UC-03.5` -> `[PASS]`, summary counts, verification evidence) and `docs/task.md` (`UC-03` -> `[PASS]`, next milestone `UC-04`)

---

## Dependencies & Execution Order

- **Phase 1 (T001–T002)** -> blocks Phase 3–7 DB/migration tasks.
- **Phase 2 (T003–T004)** -> parallelizable (`[P]`), blocks Phase 3–6 service/repository updates.
- **Phases 3, 4, 5, 6** -> depend on Phases 1–2; Phase 5 (`BookingService`) is file-independent of Phases 3 -> 4 -> 6 (`LocationRepository`/`LocationService`) and can run in parallel with them, while Phases 3, 4, and 6 should execute sequentially on `location.*`.
- **Phase 7 (T016–T019)** -> depends on Phases 3–6 completion.

## Implementation Strategy

1. Complete Schema Migration (Phase 1) + DTO Contracts (Phase 2).
2. Execute TDD cycles per story: write failing unit test -> implement repository/service fix -> confirm green.
3. Run mocked E2E + live MySQL E2E + build/lint gates -> independent Spec Review -> update audit/task docs.
