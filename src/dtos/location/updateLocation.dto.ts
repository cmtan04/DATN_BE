import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Trim } from '@/common/validators/validators';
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
  @ValidateNested()
  @Type(() => UpdateLocationAddressRequestDto)
  address?: UpdateLocationAddressRequestDto;

  @ApiPropertyOptional({ example: 'Can ho view ho Tay' })
  @IsOptional()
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
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  price?: number;

  @ApiPropertyOptional({ example: 'VND/đêm' })
  @IsOptional()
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
  hourlyPrice?: number | null;

  @ApiPropertyOptional({ example: 800000, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  nightlyPrice?: number | null;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minHours?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  area?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxGuestCount?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationTypeId?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: () => [CreateLocationServiceRequestDto] })
  @IsOptional()
  @IsArray()
  @ArrayUnique((service: CreateLocationServiceRequestDto) => service.serviceId)
  @ValidateNested({ each: true })
  @Type(() => CreateLocationServiceRequestDto)
  services?: CreateLocationServiceRequestDto[];

  @ApiPropertyOptional({ type: () => [CreateLocationMediaRequestDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => CreateLocationMediaRequestDto)
  media?: CreateLocationMediaRequestDto[];
}
