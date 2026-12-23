import { Trim } from '@/common/validators/validators';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  Max,
  IsNumber,
  IsDate,
  IsBoolean,
} from 'class-validator';

export type LocationSortBy = 'price' | 'area' | 'averageRating' | 'createdAt';
export type LocationSortOrder = 'ASC' | 'DESC';
export const LOCATION_SORT_BY_VALUES: string[] = [
  'price',
  'area',
  'averageRating',
  'createdAt',
];
export const LOCATION_SORT_ORDER_VALUES: string[] = ['ASC', 'DESC'];

function parseServiceIdsTransform(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const rawItems: unknown[] = Array.isArray(value)
    ? value.flatMap((entry: unknown): unknown[] =>
        typeof entry === 'string' ? entry.split(',') : [entry],
      )
    : typeof value === 'string'
      ? value.split(',')
      : [value];

  const trimmedItems: unknown[] = rawItems
    .map((item: unknown): unknown =>
      typeof item === 'string' ? item.trim() : item,
    )
    .filter((item) => item !== '' && item !== undefined && item !== null);

  if (trimmedItems.length === 0) {
    return undefined;
  }

  const numericItems = trimmedItems.map((item) => Number(item));
  const hasInvalidNumber = numericItems.some((num) => Number.isNaN(num));
  return hasInvalidNumber ? numericItems : Array.from(new Set(numericItems));
}

export class GetLocationsQueryDto {
  @ApiPropertyOptional({
    description: 'Page number for pagination',
    default: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number;

  // Cut to 100 instead of refused: the web map asks for every match at once.
  @ApiPropertyOptional({
    description: 'Number of items per page, at most 100',
    default: 10,
  })
  @Transform(({ value }: { value: unknown }) => Math.min(Number(value), 100))
  @IsInt()
  @Min(1)
  limit: number;

  @ApiPropertyOptional({ description: 'Guest count', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  guestCount?: number;

  @ApiPropertyOptional({
    description: 'For user to filter their favourite locations',
    example: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined) return undefined;
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  isFavourite?: boolean;

  @ApiPropertyOptional({
    description:
      'Retained for compatibility; list search does not filter room availability by date',
    example: '2024-01-01',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description:
      'Retained for compatibility; list search does not filter room availability by date',
    example: '2024-01-31',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date;

  @ApiPropertyOptional({ description: 'Minimum price', example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Maximum price', example: 20000000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Minimum area', example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minArea?: number;

  @ApiPropertyOptional({ description: 'Maximum area', example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxArea?: number;

  @ApiPropertyOptional({ description: 'Location type ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationTypeId?: number;

  @ApiPropertyOptional({
    description:
      'Amenity service IDs (location must include ALL specified IDs)',
    type: [Number],
    example: [1, 2],
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseServiceIdsTransform(value))
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  serviceIds?: number[];

  @ApiPropertyOptional({
    description:
      'Search by location name or address keyword, accent-insensitive',
    example: 'Ha Noi',
  })
  @IsOptional()
  @Trim()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({ description: 'Sort by field', example: 'price' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsIn(LOCATION_SORT_BY_VALUES)
  sortBy?: LocationSortBy;

  @ApiPropertyOptional({ description: 'Sort order', default: 'ASC' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsIn(LOCATION_SORT_ORDER_VALUES)
  sortOrder?: LocationSortOrder;

  @ApiPropertyOptional({
    example: 21.0285,
    description: 'Latitude of the search center for radius search.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ApiPropertyOptional({
    example: 105.8542,
    description: 'Longitude of the search center for radius search.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @ApiPropertyOptional({
    example: 3,
    description:
      'Search radius in kilometers (defaults to 10 km when lat and lng are supplied).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(100)
  radiusKm?: number;
}

export class GetLocationAddressResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  fullAddress: string;

  @ApiPropertyOptional()
  province?: string;

  @ApiPropertyOptional()
  district?: string;

  @ApiPropertyOptional()
  country?: string;

  @ApiPropertyOptional()
  region?: string;

  @ApiProperty()
  lat: number;

  @ApiProperty()
  lng: number;
}

export type LocationStatus = 'active' | 'hidden' | 'locked';

/** For the owner and the admin only: guests never see closed locations. */
export class ManagedLocationsQueryDto extends GetLocationsQueryDto {
  @ApiPropertyOptional({
    enum: ['active', 'hidden', 'locked'],
    description: 'locked wins over hidden',
  })
  @IsOptional()
  @IsIn(['active', 'hidden', 'locked'])
  status?: LocationStatus;
}

export class GetLocationOwnerResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ type: String, nullable: true })
  fullName: string | null;

  @ApiProperty({ type: String, nullable: true })
  phoneNumber: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;
}

export class GetLocationServiceResponseDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  isFree: boolean;

  @ApiPropertyOptional()
  price?: number;

  @ApiPropertyOptional()
  priceUnit?: string;

  @ApiProperty()
  isActive: boolean;
}

export class GetLocationTypeResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  code: string;

  @ApiPropertyOptional()
  typeUnit?: string;

  @ApiPropertyOptional()
  canHaveMultiRoom?: boolean;

  @ApiPropertyOptional({
    description: 'false: no longer offered to other locations',
  })
  isActive?: boolean;
}

export class GetLocationMediaResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  type: string;

  @ApiProperty()
  url: string;

  @ApiPropertyOptional()
  displayOrder?: number;
}

export class LocationDto {
  @ApiPropertyOptional()
  createdAt?: Date;

  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiProperty()
  price: number;

  @ApiProperty()
  priceUnit: string;

  @ApiProperty()
  area: number;

  @ApiProperty()
  maxGuestCount: number;

  @ApiProperty()
  averageRating: number;

  @ApiProperty({ description: 'Reviews a guest can read' })
  reviewCount: number;

  @ApiPropertyOptional()
  quantity?: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  hourlyPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  nightlyPrice?: number | null;

  @ApiPropertyOptional()
  minHours?: number;

  @ApiPropertyOptional()
  bufferMinutes?: number;

  @ApiProperty()
  isFavourite: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  isLocked: boolean;

  @ApiProperty({ type: () => GetLocationAddressResponseDto, nullable: true })
  address: GetLocationAddressResponseDto | null;

  @ApiProperty({ type: () => GetLocationTypeResponseDto, nullable: true })
  type: GetLocationTypeResponseDto | null;

  @ApiProperty({ type: () => GetLocationMediaResponseDto, nullable: true })
  thumbnailMedia: GetLocationMediaResponseDto | null;
}

export class GetLocationDetailResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description?: string | null;

  @ApiProperty()
  price: number;

  @ApiProperty({ type: Number, nullable: true })
  hourlyPrice: number | null;

  @ApiProperty({ type: Number, nullable: true })
  nightlyPrice: number | null;

  @ApiProperty()
  minHours: number;

  @ApiProperty()
  bufferMinutes: number;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  priceUnit: string;

  @ApiProperty()
  area: number;

  @ApiProperty()
  maxGuestCount: number;

  @ApiProperty()
  averageRating: number;

  @ApiProperty({ description: 'Reviews a guest can read' })
  reviewCount: number;

  @ApiProperty()
  isFavourite: boolean;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  isLocked: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: () => GetLocationOwnerResponseDto, nullable: true })
  owner: GetLocationOwnerResponseDto | null;

  @ApiProperty({ type: () => GetLocationAddressResponseDto, nullable: true })
  address: GetLocationAddressResponseDto | null;

  @ApiProperty({ type: () => GetLocationTypeResponseDto, nullable: true })
  type: GetLocationTypeResponseDto | null;

  @ApiProperty({ type: () => [GetLocationMediaResponseDto] })
  media: GetLocationMediaResponseDto[];

  @ApiProperty({ type: () => [GetLocationServiceResponseDto] })
  services: GetLocationServiceResponseDto[];
}

export class LocationPaginationMetaDto {
  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  total: number;

  @ApiProperty()
  totalPages: number;
}

export class GetLocationsResponseDto {
  @ApiProperty({ type: () => [LocationDto] })
  data: LocationDto[];

  @ApiProperty({ type: () => LocationPaginationMetaDto })
  meta: LocationPaginationMetaDto;
}
