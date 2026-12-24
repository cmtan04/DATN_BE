import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PickType,
} from '@nestjs/swagger';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { ErrorResponseDto } from '@/common/errors/error-response.dto';
import { SignInRequestDto } from './auth/signIn.dto';
import { LocationPaginationMetaDto } from './location/getLocations.dto';
import {
  CreateUnlockRequestDto,
  UnlockRequestDto,
} from './location-unlock.dto';

/** A blocked user has no session, so the password stands in for one. */
export class RequestAccountUnlockDto extends IntersectionType(
  PickType(SignInRequestDto, ['email', 'password'] as const),
  CreateUnlockRequestDto,
) {}

export class AccountLockDto {
  @ApiProperty({ type: String, nullable: true })
  reason: string | null;

  @ApiProperty({ type: Date, nullable: true })
  lockedAt: Date | null;

  @ApiProperty({
    type: () => UnlockRequestDto,
    nullable: true,
    description: 'Newest one since the account was blocked',
  })
  unlockRequest: UnlockRequestDto | null;
}

export class SignInRefusedDto extends ErrorResponseDto {
  @ApiPropertyOptional({
    type: () => AccountLockDto,
    description:
      'Only when code is AUTH_ACCOUNT_BLOCKED and the email is verified',
  })
  lock?: AccountLockDto;
}

class UnlockRequestUserDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ type: String, nullable: true })
  fullName: string | null;

  @ApiProperty()
  email: string;

  @ApiProperty({ type: String, nullable: true })
  phoneNumber: string | null;

  @ApiProperty({ enum: UserRole })
  userRole: UserRole;

  @ApiProperty({ enum: UserStatus })
  status: UserStatus;

  @ApiProperty({ type: String, nullable: true })
  lockReason: string | null;

  @ApiProperty({ type: Date, nullable: true })
  lockedAt: Date | null;
}

export class ManagedAccountUnlockRequestDto extends UnlockRequestDto {
  @ApiProperty({ type: () => UnlockRequestUserDto })
  user: UnlockRequestUserDto;
}

export class AccountUnlockRequestsResponseDto {
  @ApiProperty({ type: () => [ManagedAccountUnlockRequestDto] })
  data: ManagedAccountUnlockRequestDto[];

  @ApiProperty({ type: () => LocationPaginationMetaDto })
  meta: LocationPaginationMetaDto;

  @ApiProperty({ description: 'All waiting requests, whatever the filter' })
  pendingCount: number;
}
