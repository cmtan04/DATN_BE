import { Trim } from '@/common/validators/validators';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateLocationReviewRequestDto {
  @ApiProperty({ description: 'ID don dat cho da hoan thanh', example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bookingId: number;

  @ApiProperty({
    description: 'Diem danh gia (1-5)',
    minimum: 1,
    maximum: 5,
    example: 5,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({
    description: 'Noi dung nhan xet',
    example: 'Dia diem sach se, chu nha nhiet tinh.',
  })
  @IsOptional()
  @IsString()
  @Trim()
  @MaxLength(2000)
  comment?: string;
}

export class ReplyLocationReviewRequestDto {
  @ApiProperty({
    description: 'Noi dung phan hoi cua chu co so',
    example: 'Cam on ban da ghe tham va danh gia!',
  })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(2000)
  ownerReply: string;
}

export class UpdateLocationReviewVisibilityRequestDto {
  @ApiProperty({
    description: 'An danh gia (true) hoac hien thi lai (false)',
    example: true,
  })
  @IsBoolean()
  isHidden: boolean;
}

export class ReportLocationReviewRequestDto {
  @ApiProperty({
    description: 'Ly do bao cao danh gia vi pham',
    example: 'Ngon tu khong phu hop hoac spam.',
  })
  @IsString()
  @Trim()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class GetLocationReviewsQueryDto {
  @ApiPropertyOptional({ description: 'So trang', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'So ban ghi moi trang', default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Loc theo so sao (1-5)',
    minimum: 1,
    maximum: 5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({
    description: 'Loc theo trang thai phan hoi cua chu co so (true/false)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  hasReply?: boolean;
}

export class LocationReviewItemDto {
  id: number;
  userId: number;
  locationId: number;
  bookingId: number;
  rating: number;
  comment: string | null;
  ownerReply: string | null;
  repliedAt: Date | null;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
  userFullName: string | null;
  userAvatarUrl: string | null;
}

export class GetLocationReviewsResponseDto {
  items: LocationReviewItemDto[];
  total: number;
  page: number;
  limit: number;
  averageRating: number;
  ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number>;
}
