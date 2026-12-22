# Implementation Plan: UC-03 Location Discovery, Availability Check & Favourites

**Branch**: `003-uc03-location-discovery` | **Date**: 2026-12-18 | **Spec**: [spec.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/spec.md)

**Input**: Feature specification from [spec.md](file:///d:/DATN/CODE/be-datn/specs/003-uc03-location-discovery/spec.md)

## Summary

Fix all `MISMATCH` and `PARTIAL` findings across `UC-03.1`–`UC-03.5` (`BE-05` and visibility portion of `BE-14`) in `be-datn`:
1. Introduce `TBLocation.isLocked` via versioned TypeORM migration `1797552000000-uc03-location-is-locked.ts`.
2. Enforce `isActive = true AND isLocked = false` across public search, location detail (`404` when missing/inactive/locked), related locations (`404` when source unavailable), and availability checks (`404` when unavailable).
3. Support accent-insensitive `keyword` matching on BOTH `location.name` and `address.normalFullAddress`, `ALL`-matching `serviceIds` amenity filter, and range/geo input validation in `GET /locations`.
4. Return complete detail fields (`quantity`, `hourlyPrice`, `nightlyPrice`, `minHours`, `bufferMinutes`, `isActive`, `isLocked`, `owner`) in `GET /locations/:id`.
5. Upgrade `GET /booking/available-rooms` to reject past time ranges, enforce `minHours` and active mode pricing, accept optional `roomCount` (default `1`), and return `{ availableRooms, bookingType, unitPrice, durationUnits, roomCount, estimatedTotal, depositAmount }`.
6. Require authentication (`401`) on `GET /locations?isFavourite=true`, preserve saved inactive/locked items in the favourites list with `isActive`/`isLocked` flags (`Q-02`), and allow unfavouriting saved unavailable items while blocking new favourites on unavailable locations (`UC-03.4`).

## Technical Context

**Language/Version**: TypeScript 5.7.3, Node.js (NestJS 11)  
**Primary Dependencies**: `@nestjs/common`, `@nestjs/typeorm`, `typeorm` 0.3.30, `class-validator`, `class-transformer`, `@nestjs/swagger`  
**Storage**: MySQL 8.0 (InnoDB) via TypeORM migrations (`src/migrations/`)  
**Testing**: Jest 30 + Supertest (`npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, live isolated MySQL schema E2E)  
**Target Platform**: Node.js REST API (`be-datn`) serving `fe-datn` and `mobile-app`  
**Project Type**: Backend web service (`src/` + `test/`)  
**Performance Goals**: Single-query/bounded-subquery paginated discovery and single-location Sweep-Line availability computation without N+1 queries  
**Constraints**: Zero destructive `synchronize`; zero breaking changes to existing UC-01/UC-02 endpoints; strict `401`/`400`/`404` semantics; `npm run build` + `npm run lint` (`0` warnings/errors)  
**Scale/Scope**: `location` and `booking` read/favourite modules (5 endpoints)

## Constitution Check

- **Principle I (Modular Layered Architecture & DI Boundaries)**: PASS — Strictly preserves `controllers -> services -> repositories -> entities`. Validation and auth checks remain in DTOs/guards/services; SQL query building remains in `LocationRepository` and `BookingRepository`.
- **Principle II (Transactional Integrity & Zero-Overbooking Concurrency)**: PASS — `UC-03.3` reuses `BookingRepository.getAvailableRooms` Sweep-Line concurrency logic without altering booking write locks.
- **Principle III (Security, Unified Account & Audience Isolation)**: PASS — Public discovery routes remain `@Public()` while `isFavourite=true` enforces authenticated `userId` (`401`) and `toggle-favourite` remains JWT-protected.
- **Principle IV (Schema Discipline & API Contract Consistency)**: PASS — Adds `isLocked` via versioned TypeORM migration (`1797552000000-uc03-location-is-locked.ts`), preserves `BaseEntity` audit columns, updates Swagger DTO annotations, and returns consistent `200`/`400`/`401`/`404` responses.
- **Principle V (Pragmatic Verification & Simplicity)**: PASS — Reuses existing `buildCleanedVietNameseString`, `resolveBookingWindow`, `calculateDurationHours`, `getDateRange`, and `BookingRepository.getAvailableRooms`; adds targeted Jest unit, mocked E2E, and live MySQL E2E tests.

*Post-Design Re-Check*: Zero constitution violations; no complexity exemptions required.

## Project Structure

### Documentation (this feature)

```text
specs/003-uc03-location-discovery/
├── spec.md                              # Clarified feature spec + Decision log
├── plan.md                              # This file
├── research.md                          # Phase 0 technical decisions
├── data-model.md                        # Phase 1 entity & DTO schema
├── quickstart.md                        # Phase 1 runnable verification guide
├── contracts/
│   └── uc03-location-discovery.md       # HTTP contracts for UC-03.1..UC-03.5
├── checklists/
│   ├── requirements.md                  # Spec quality checklist (16/16 pass)
│   └── api-and-security.md              # API & security requirements checklist
└── tasks.md                             # Phase 2 actionable task breakdown
```

### Source Code (repository root)

```text
src/
├── entities/location/
│   └── location.entity.ts               # Add isLocked boolean column
├── migrations/
│   └── 1797552000000-uc03-location-is-locked.ts
├── dtos/
│   ├── location/getLocations.dto.ts     # serviceIds, owner/pricing/lock fields + Swagger @ApiProperty
│   └── booking.dto.ts                   # roomCount, pricing/deposit response fields + Swagger @ApiProperty
├── repositories/
│   ├── location.repository.ts           # isActive/isLocked filters & mapping (getLocations, findRelatedLocations, getAdminLocations), name+address keyword, serviceIds ALL, detail fields, related/toggle rules
│   ├── location.repository.spec.ts      # Unit tests for query builder & visibility/related/toggle
│   └── booking.repository.ts            # Add findLocationForAvailability helper (controllers -> services -> repositories -> entities)
├── services/
│   ├── location.service.ts              # 401 isFavourite guard, range/geo validation, 404 detail/related, toggle rules
│   ├── location.service.spec.ts         # Unit tests for UC-03.1, 3.2, 3.4, 3.5
│   ├── booking.service.ts               # UC-03.3 availability + validation + cost/deposit calculation
│   └── booking.service.spec.ts          # Unit tests for UC-03.3 (hourly, nightly, past, minHours, sold-out, locked)
└── controllers/
    ├── location.controller.ts           # Swagger @ApiOperation/@ApiResponse (200/400/401/404) & 404 propagation
    └── booking.controller.ts            # Swagger @ApiOperation/@ApiResponse (200/400/404) on GET /booking/available-rooms

test/
├── uc03-location-discovery.e2e-spec.ts  # Mocked Supertest E2E for UC-03.1..UC-03.5
└── uc03-live-db.e2e-spec.ts             # Live MySQL 3306 + migration E2E for UC-03.1..UC-03.5
```

**Structure Decision**: Reuse the existing flat NestJS module layout (`src/entities`, `src/dtos`, `src/repositories`, `src/services`, `src/controllers`, `src/migrations`, `test/`) matching `UC-01` and `UC-02`.

## Complexity Tracking

No constitution violations to justify.
