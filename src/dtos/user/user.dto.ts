import {
  OwnerRequestStatus,
  UserRole,
  UserStatus,
} from '@assets/enum/user.enum';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import {
  PHONE_REGEX,
  PHONE_RULE_MESSAGE,
  Trim,
} from '@/common/validators/validators';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UserDecoratorDtoResponse {
  id: number;
  email: string;
  phone?: string;
  fullName?: string;
  dateOfBirth?: Date;
  status: UserStatus;
  role: UserRole;
  aud?: TokenAudience;
  jti?: string;
}

export class UserProfile {
  fullName: string;
  phoneNumber: string;
  avatarUrl?: string;
}

export class User {
  id: number;
  email: string;
  userRole: UserRole;
  status: UserStatus;
  ownerRequestStatus: OwnerRequestStatus;
  profile: UserProfile;
}

export class UpdateCurrentUserRequestDto {
  @ApiPropertyOptional({ example: 'Nguyen Van A' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName?: string;

  @ApiPropertyOptional({ example: '0912345678' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(PHONE_REGEX, { message: PHONE_RULE_MESSAGE })
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/avatar.png' })
  @IsOptional()
  @Trim()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  avatarUrl?: string;
}
