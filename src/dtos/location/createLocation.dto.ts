import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  ArrayUnique,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GetLocationDetailResponseDto } from './getLocations.dto';
import {
  IsLocationMedia,
  MAX_BUFFER_MINUTES,
  MAX_INT,
  Trim,
} from '@/common/validators/validators';

type LocationMediaType = 'image' | 'video';

const LocationMediaTypeValues: LocationMediaType[] = ['image', 'video'];

export class CreateLocationAddressRequestDto {
  @ApiProperty({ example: '123 Tran Phu, Ha Dong, Ha Noi' })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  fullAddress: string;

  @ApiProperty({ example: 'Ha Noi' })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  province: string;

  @ApiProperty({ example: 'Ha Dong' })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  district: string;

  @ApiProperty({ example: 'Viet Nam' })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  country: string;

  @ApiProperty({ example: 21.0285 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @ApiProperty({ example: 105.8542 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;
}

export class CreateLocationServiceRequestDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  serviceId: number;

  @ApiProperty({ example: true, default: true })
  @IsBoolean()
  isFree: boolean;

  @ApiPropertyOptional({ example: 150000 })
  @ValidateIf(
    (object: CreateLocationServiceRequestDto) => object.isFree === false,
  )
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_INT)
  price?: number;

  @ApiPropertyOptional({ example: 'VND/tháng' })
  @IsOptional()
  @ValidateIf(
    (object: CreateLocationServiceRequestDto) => object.isFree === false,
  )
  @IsString()
  @Trim()
  @IsNotEmpty({ message: 'Vui lòng nhập đơn vị giá khi tiện ích có tính phí' })
  @MaxLength(50)
  priceUnit?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateLocationMediaRequestDto {
  @ApiProperty({ example: 'image' })
  @Trim()
  @IsString()
  @IsIn(LocationMediaTypeValues)
  @MaxLength(50)
  type: LocationMediaType;

  @ApiProperty({
    example:
      'https://res.cloudinary.com/demo/image/upload/v1234567890/locations/sample.jpg',
  })
  @Trim()
  @IsString()
  @IsUrl()
  @MaxLength(500)
  url: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  displayOrder?: number;
}

export class CreateLocationRequestDto {
  @ApiProperty({ example: 'Can ho view ho Tay' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'Can ho day du tien nghi' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') {
      return value;
    }

    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  })
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ example: 1200000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  price: number;

  @ApiProperty({ example: 'VND/tháng' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  priceUnit: string;

  @ApiPropertyOptional({ example: 150000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  hourlyPrice?: number;

  @ApiPropertyOptional({ example: 800000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  nightlyPrice?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  minHours?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_BUFFER_MINUTES)
  bufferMinutes?: number;

  @ApiProperty({ example: 45 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  area: number;

  @ApiProperty({ example: 4 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  maxGuestCount: number;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  quantity: number;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  locationTypeId: number;

  @ApiProperty({ type: () => [CreateLocationMediaRequestDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsLocationMedia()
  @ValidateNested({ each: true })
  @Type(() => CreateLocationMediaRequestDto)
  media: CreateLocationMediaRequestDto[];

  @ApiProperty({ type: () => CreateLocationAddressRequestDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CreateLocationAddressRequestDto)
  address: CreateLocationAddressRequestDto;

  @ApiPropertyOptional({ type: () => [CreateLocationServiceRequestDto] })
  @IsOptional()
  @IsArray()
  @ArrayUnique((service: CreateLocationServiceRequestDto) => service.serviceId)
  @ValidateNested({ each: true })
  @Type(() => CreateLocationServiceRequestDto)
  services?: CreateLocationServiceRequestDto[];
}

export class CreateLocationRepositoryDto extends CreateLocationRequestDto {
  ownerId: number;
}

export type CreateLocationResponseDto = GetLocationDetailResponseDto;
