import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  IsLocationMedia,
  MAX_BUFFER_MINUTES,
  MAX_INT,
  OptionalNotNull,
  Trim,
} from '@/common/validators/validators';
import {
  CreateLocationAddressRequestDto,
  CreateLocationMediaRequestDto,
  CreateLocationServiceRequestDto,
} from './createLocation.dto';

/**
 * province, district and country are checked in the repository: they may only
 * be missing when the address did not move.
 */
export class UpdateLocationAddressRequestDto extends PickType(
  CreateLocationAddressRequestDto,
  ['fullAddress', 'lat', 'lng'] as const,
) {
  @ApiPropertyOptional({ example: 'Ha Noi' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  province?: string;

  @ApiPropertyOptional({ example: 'Ha Dong' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  district?: string;

  @ApiPropertyOptional({ example: 'Viet Nam' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  country?: string;
}

export class UpdateLocationRequestDto {
  @ApiPropertyOptional({ type: () => UpdateLocationAddressRequestDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateLocationAddressRequestDto)
  address?: UpdateLocationAddressRequestDto;

  @ApiPropertyOptional({ example: 'Can ho view ho Tay' })
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({ example: 'Can ho day du tien nghi', nullable: true })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ example: 1200000 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  price?: number;

  @ApiPropertyOptional({ example: 'VND/đêm' })
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  priceUnit?: string;

  @ApiPropertyOptional({ example: 150000, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  hourlyPrice?: number | null;

  @ApiPropertyOptional({ example: 800000, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  nightlyPrice?: number | null;

  @ApiPropertyOptional({ example: 2 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  minHours?: number;

  @ApiPropertyOptional({ example: 30 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_BUFFER_MINUTES)
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 45 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  area?: number;

  @ApiPropertyOptional({ example: 2 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  quantity?: number;

  @ApiPropertyOptional({ example: 4 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  maxGuestCount?: number;

  @ApiPropertyOptional({ example: 1 })
  @OptionalNotNull()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  locationTypeId?: number;

  @ApiPropertyOptional({ example: true })
  @OptionalNotNull()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: () => [CreateLocationServiceRequestDto] })
  @OptionalNotNull()
  @IsArray()
  @ArrayUnique((service: CreateLocationServiceRequestDto) => service.serviceId)
  @ValidateNested({ each: true })
  @Type(() => CreateLocationServiceRequestDto)
  services?: CreateLocationServiceRequestDto[];

  @ApiPropertyOptional({ type: () => [CreateLocationMediaRequestDto] })
  @OptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsLocationMedia()
  @ValidateNested({ each: true })
  @Type(() => CreateLocationMediaRequestDto)
  media?: CreateLocationMediaRequestDto[];
}
