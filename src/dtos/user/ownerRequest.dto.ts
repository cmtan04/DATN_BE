import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Trim } from '@/common/validators/validators';

export class OwnerRequestDto {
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

  @ApiPropertyOptional({ example: 'Mo ta co so kinh doanh' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description: '6-digit OTP (required if verificationToken is omitted)',
    example: '123456',
  })
  @ValidateIf((o: OwnerRequestDto) => !o.verificationToken)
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
