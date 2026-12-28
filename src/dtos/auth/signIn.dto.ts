import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import { NormalizeEmail } from '@/common/validators/validators';

export class SignInRequestDto {
  @ApiProperty({ example: 'owner@test.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: 'Password@123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  password: string;

  @ApiPropertyOptional({
    description: 'Remember me option',
    default: false,
    example: true,
  })
  @Type(() => Boolean)
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  @ApiPropertyOptional({
    description: 'Target platform scope (defaults to client if omitted)',
    enum: ['client', 'cms'],
    default: 'client',
  })
  @IsOptional()
  @IsIn(['client', 'cms'])
  audience?: TokenAudience;
}

export class SignInResponseDto {
  @ApiProperty({ example: 'Sign in successfully' })
  message: string;

  @ApiProperty()
  accessToken: string;

  @ApiPropertyOptional()
  refreshToken?: string;
}

export class RefreshTokenRequestDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
