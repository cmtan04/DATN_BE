# Data Model — UC-03 Location Discovery, Availability Check & Favourites

**Feature**: `003-uc03-location-discovery` | **Date**: 2026-12-18

## 1. Entity Changes

### `TBLocation` (`tb_location` — `src/entities/location/location.entity.ts`)
| Field | Type & Constraints | Default | Description |
| :--- | :--- | :--- | :--- |
| `isActive` | `boolean`, `nullable: false` | `true` | Existing owner availability toggle flag (`UC-03` public exclusion, `Q-02` favourites visibility) |
| `isLocked` | `boolean`, `nullable: false` | `false` | Administrator moderation lock flag (`UC-03` public exclusion, `Q-02` favourites visibility, `BE-14` readiness) |

*Migration*: `src/migrations/1797552000000-uc03-location-is-locked.ts` adds `isLocked tinyint(1) NOT NULL DEFAULT 0` to `tb_location` (with safe rollback `DROP COLUMN isLocked`).

## 2. Query & Request DTO Contracts

### `GetLocationsQueryDto` (`src/dtos/location/getLocations.dto.ts`)
| Field | Validation / Transform | Default | Notes |
| :--- | :--- | :--- | :--- |
| `page` | `@Type(() => Number) @IsInt() @Min(1)` | Required (no default) | Existing required pagination page parameter |
| `limit` | `@Type(() => Number) @IsInt() @Min(1)` | Required (no default) | Existing required pagination page size parameter |
| `isFavourite` | `@IsOptional() @IsBoolean()` | `undefined` | When `true`, requires authenticated `userId` (`401` otherwise) |
| `keyword` | `@IsOptional() @Trim() @IsString()` | `undefined` | Accent-insensitive match against BOTH `location.name` and `address.normalFullAddress` |
| `serviceIds` | `@IsOptional() @Transform(comma/array -> deduplicated number[]) @IsArray() @IsInt({ each: true }) @Min(1, { each: true })` | `undefined` | Deduplicated list filtering locations offering `ALL` specified active `serviceId`s |
| `startDate` / `endDate` | `@IsOptional() @Type(() => Date) @IsDate()` | `undefined` | Retained for backward DTO compatibility; does NOT filter list results (`Q-01`) |
| `minPrice`, `maxPrice`, `minArea`, `maxArea` | `@IsOptional() @Type(() => Number) @IsInt() @Min(0)` | `undefined` | Service rejects `minPrice > maxPrice` or `minArea > maxArea` (`400 BadRequestException`) |
| `lat`, `lng`, `radiusKm` | Existing coordinate/radius validators | `undefined` | Service rejects incomplete geo parameters (`400` if only one of `lat`/`lng` is supplied, or `radiusKm` without `lat`+`lng`); when `lat`+`lng` are given without `radiusKm`, radius defaults to `10` km (or skips radius filter when all three omitted) |

### `GetAvailableRoomsRequestDto` (`src/dtos/booking.dto.ts`)
| Field | Validation / Transform | Default | Notes |
| :--- | :--- | :--- | :--- |
| `locationId` | `@Type(() => Number) @IsInt() @Min(1)` | — | Target active unlocked location ID |
| `bookingType` | `@IsOptional() @IsEnum(BookingType)` | `BookingType.NIGHTLY` | `NIGHTLY` or `HOURLY` |
| `startDate`, `endDate` | Required when `NIGHTLY`; `endDate > startDate` | — | Must not be in the past (`startDate < todayDateOnly` -> `400`) |
| `startTime`, `endTime` | Required when `HOURLY`; `endTime > startTime` | — | `startTime` must not be in the past (`< now` -> `400`); duration must satisfy `>= location.minHours` (`400`) |
| `roomCount` | `@IsOptional() @Type(() => Number) @IsInt() @Min(1)` | `1` | Number of rooms used to compute `estimatedTotal` and `depositAmount` (`Q-03`) |

## 3. Response DTO Contracts *(classes for Swagger `@ApiProperty` metadata)*

### `LocationDto` (`src/dtos/location/getLocations.dto.ts`)
Added/confirmed fields:
- `isActive: boolean` (always `true` on public search; reflects actual DB state on `isFavourite=true`)
- `isLocked: boolean` (always `false` on public search; reflects actual DB state on `isFavourite=true`)

### `GetLocationOwnerResponseDto` (`src/dtos/location/getLocations.dto.ts`)
- `id: number`
- `fullName: string | null`
- `phoneNumber: string | null`
- `avatarUrl: string | null`

### `GetLocationDetailResponseDto` (`src/dtos/location/getLocations.dto.ts`)
Existing fields plus missing `UC-03.2` fields:
- `quantity: number`
- `hourlyPrice: number | null`
- `nightlyPrice: number | null`
- `minHours: number`
- `bufferMinutes: number`
- `isActive: boolean`
- `isLocked: boolean`
- `owner: GetLocationOwnerResponseDto | null`

### `GetAvailableRoomsResponseDto` (`src/dtos/booking.dto.ts`)
- `availableRooms: number`
- `bookingType: BookingType`
- `unitPrice: number`
- `durationUnits: number`
- `roomCount: number`
- `estimatedTotal: number`
- `depositAmount: number` (`Math.round(estimatedTotal * 0.15)`)
