import { OwnerRequestStatus, UserRole } from '@assets/enum/user.enum';
import { UserProfile } from '@/dtos/user/user.dto';
import { Trim } from '@/common/validators/validators';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export type AdminOwnerStatusQuery = 'pending' | 'approved' | 'rejected';
export const ADMIN_OWNER_STATUS_QUERY_VALUES: AdminOwnerStatusQuery[] = [
  'pending',
  'approved',
  'rejected',
];
export const UPDATE_OWNER_STATUS_VALUES = ['approved', 'rejected'] as const;

export type AdminOwnerSortBy = 'createdAt' | 'email' | 'ownerRequestStatus';
export const ADMIN_OWNER_SORT_BY_VALUES: AdminOwnerSortBy[] = [
  'createdAt',
  'email',
  'ownerRequestStatus',
];
export const ADMIN_OWNER_SORT_ORDER_VALUES = ['ASC', 'DESC'] as const;
export type AdminOwnerSortOrder =
  (typeof ADMIN_OWNER_SORT_ORDER_VALUES)[number];

export class AdminOwnerListQueryDto {
  @ApiPropertyOptional({ description: 'Số trang', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    description: 'Số lượng bản ghi mỗi trang',
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({
    description: 'Trường cần sắp xếp',
    default: 'updatedAt',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsIn(ADMIN_OWNER_SORT_BY_VALUES)
  sortBy?: AdminOwnerSortBy;

  @ApiPropertyOptional({ description: 'Thứ tự sắp xếp', default: 'DESC' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsIn(ADMIN_OWNER_SORT_ORDER_VALUES)
  sortOrder?: AdminOwnerSortOrder;

  @ApiPropertyOptional({
    description: 'Từ khóa tìm kiếm (email, tên, số điện thoại)',
  })
  @IsOptional()
  @Trim()
  @IsString()
  keyword?: string;

  @ApiPropertyOptional({
    description: 'Trạng thái yêu cầu chủ phòng',
    enum: ADMIN_OWNER_STATUS_QUERY_VALUES,
  })
  @IsOptional()
  @IsIn(ADMIN_OWNER_STATUS_QUERY_VALUES)
  status?: AdminOwnerStatusQuery;
}

export class UpdateOwnerStatusRequestDto {
  @IsIn(UPDATE_OWNER_STATUS_VALUES)
  status: 'approved' | 'rejected';

  @ApiPropertyOptional({ description: 'Lý do từ chối (bắt buộc khi từ chối)' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  rejectReason?: string;
}

export class RevokeOwnerRequestDto {
  @ApiProperty({ description: 'Shown to the person', maxLength: 500 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class PayoutTotalsDto {
  @ApiProperty({ example: 1 })
  count: number;

  @ApiProperty({ example: 150000, description: 'VND' })
  amount: number;
}

export class OwnerRevocationPreviewDto {
  @ApiProperty()
  canRevoke: boolean;

  @ApiProperty({ description: 'Blocks: bookings that are not finished' })
  openBookings: number;

  @ApiProperty({ description: 'Blocks: transfers that are running' })
  processingPayouts: PayoutTotalsDto;

  @ApiProperty({ description: 'Blocks: unpaid, the bank account is known' })
  payablePayouts: PayoutTotalsDto;

  @ApiProperty({
    description: 'Does not block: owed, but there is no bank account to pay to',
  })
  payoutsWithoutAccount: PayoutTotalsDto;

  @ApiProperty({ description: 'Places that are on and will be hidden' })
  activeLocations: number;
}

export class RevokeOwnerResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: UserRole })
  userRole: UserRole;

  @ApiProperty()
  hiddenLocations: number;
}

export interface AdminOwnerApplicationSummaryDto {
  id: number;
  businessName: string;
  businessAddress: string;
  identityDocUrl: string | null;
  description: string | null;
  status: string;
  rejectReason: string | null;
  reviewedBy: number | null;
  reviewedAt: Date | null;
}

export interface AdminOwnerResponseDto {
  id: number;
  email: string;
  userRole: UserRole;
  ownerRequestStatus: OwnerRequestStatus;
  profile: UserProfile | null;
  application?: AdminOwnerApplicationSummaryDto | null;
  updatedAt: Date;
}

export interface AdminOwnerListResponseDto {
  data: AdminOwnerResponseDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
