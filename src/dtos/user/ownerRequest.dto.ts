import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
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
    description:
      'Optional/deprecated 6-digit OTP (not required for authenticated users)',
    example: '123456',
  })
  @IsOptional()
  @Trim()
  @IsString()
  otp?: string;

  @ApiPropertyOptional({
    description:
      'Optional/deprecated token returned from POST /otp/verify (not required for authenticated users)',
  })
  @IsOptional()
  @Trim()
  @IsString()
  verificationToken?: string;
}
