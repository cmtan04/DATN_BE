import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { UnlockRequestStatus } from '@/assets/enum/location.enum';
import { Trim } from '@/common/validators/validators';
import {
  GetLocationAddressResponseDto,
  GetLocationDetailResponseDto,
  GetLocationServiceResponseDto,
  LocationPaginationMetaDto,
} from './location/getLocations.dto';
import { GetLocationQuestionsQueryDto } from './location-question.dto';

export class CreateUnlockRequestDto {
  @ApiProperty({ example: 'Tôi đã thay ảnh đúng thực tế.', maxLength: 1000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  message: string;
}

export class RejectUnlockRequestDto {
  @ApiProperty({ example: 'Vẫn còn ảnh cũ.', maxLength: 500 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class GetUnlockRequestsDto extends GetLocationQuestionsQueryDto {
  @ApiPropertyOptional({ enum: UnlockRequestStatus })
  @IsOptional()
  @IsEnum(UnlockRequestStatus)
  status?: UnlockRequestStatus;

  @ApiPropertyOptional({
    description: 'Name of the location or person, or email',
  })
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;
}

export class UnlockRequestDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  message: string;

  @ApiProperty({ enum: UnlockRequestStatus })
  status: UnlockRequestStatus;

  @ApiProperty({ type: String, nullable: true })
  rejectReason: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: Date, nullable: true })
  decidedAt: Date | null;
}

class ManagedLocationServiceDto extends GetLocationServiceResponseDto {
  @ApiProperty()
  serviceId: number;
}

class ManagedLocationAddressDto extends GetLocationAddressResponseDto {
  @ApiProperty()
  declare province: string;

  @ApiProperty()
  declare district: string;

  @ApiProperty()
  declare country: string;
}

/** For the owner and the admin: also closed locations, ready to be saved back. */
export class ManagedLocationDetailDto extends GetLocationDetailResponseDto {
  @ApiProperty({ type: () => ManagedLocationAddressDto, nullable: true })
  declare address: ManagedLocationAddressDto | null;

  @ApiProperty({
    type: () => [ManagedLocationServiceDto],
    description: 'Also those turned off here, not those the admin retired',
  })
  declare services: ManagedLocationServiceDto[];

  @ApiProperty({ type: String, nullable: true })
  lockReason: string | null;

  @ApiProperty({ type: Date, nullable: true })
  lockedAt: Date | null;

  @ApiProperty({
    type: () => UnlockRequestDto,
    nullable: true,
    description: 'Newest one since the location was locked',
  })
  unlockRequest: UnlockRequestDto | null;
}

class UnlockRequestLocationDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  isLocked: boolean;

  @ApiProperty({ type: String, nullable: true })
  lockReason: string | null;

  @ApiProperty({ type: Date, nullable: true })
  lockedAt: Date | null;
}

class UnlockRequestOwnerDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ type: String, nullable: true })
  fullName: string | null;

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty({ type: String, nullable: true })
  phoneNumber: string | null;
}

export class ManagedUnlockRequestDto extends UnlockRequestDto {
  @ApiProperty({ type: () => UnlockRequestLocationDto })
  location: UnlockRequestLocationDto;

  @ApiProperty({ type: () => UnlockRequestOwnerDto })
  owner: UnlockRequestOwnerDto;
}

export class UnlockRequestsResponseDto {
  @ApiProperty({ type: () => [ManagedUnlockRequestDto] })
  data: ManagedUnlockRequestDto[];

  @ApiProperty({ type: () => LocationPaginationMetaDto })
  meta: LocationPaginationMetaDto;

  @ApiProperty({ description: 'All waiting requests, whatever the filter' })
  pendingCount: number;
}

export const toUnlockRequest = ({
  id,
  message,
  status,
  rejectReason,
  createdAt,
  decidedAt,
}: UnlockRequestDto): UnlockRequestDto => ({
  id,
  message,
  status,
  rejectReason: rejectReason ?? null,
  createdAt,
  decidedAt: decidedAt ?? null,
});
