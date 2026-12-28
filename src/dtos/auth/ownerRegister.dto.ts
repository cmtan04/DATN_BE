import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  PASSWORD_REGEX,
  PASSWORD_RULE_MESSAGE,
  PHONE_REGEX,
  PHONE_RULE_MESSAGE,
  NormalizeEmail,
  Trim,
} from '@/common/validators/validators';

export class OwnerRegisterDto {
  @ApiProperty({ example: 'Nguyen Van Chu' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName: string;

  @ApiProperty({ example: 'owner-new@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: '0912345678' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(PHONE_REGEX, { message: PHONE_RULE_MESSAGE })
  phoneNumber: string;

  @ApiProperty({ example: 'Password123', minLength: 6 })
  @IsString()
  @IsNotEmpty()
  @MinLength(6, { message: PASSWORD_RULE_MESSAGE })
  @MaxLength(255)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_RULE_MESSAGE })
  password: string;

  @ApiProperty({ example: 'StayHub Homestay Ha Noi' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  businessName: string;

  @ApiProperty({ example: '12 Pho Hue, Hai Ba Trung, Ha Noi' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  businessAddress: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/id-card.png' })
  @IsOptional()
  @Trim()
  @IsUrl({ require_tld: false })
  @MaxLength(500)
  identityDocUrl?: string;

  @ApiPropertyOptional({ example: 'Chuoi homestay trung tam pho co' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description: '6-digit OTP (required if verificationToken is omitted)',
    example: '123456',
  })
  @ValidateIf((o: OwnerRegisterDto) => !o.verificationToken)
  @Trim()
  @IsString()
  @IsNotEmpty({
    message: 'Vui lòng cung cấp mã OTP hoặc token xác thực!',
  })
  otp?: string;

  @ApiPropertyOptional({
    description:
      'Token returned from POST /otp/verify (takes precedence over otp)',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  verificationToken?: string;
}

export class OwnerRegisterResponseDto {
  @ApiProperty()
  message: string;

  @ApiProperty()
  applicationId: number;

  @ApiProperty()
  ownerRequestStatus: number;
}
