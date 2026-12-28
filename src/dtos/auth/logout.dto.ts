import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class LogoutRequestDto {
  @ApiPropertyOptional({
    description:
      'Refresh token to also revoke (if user had rememberMe enabled)',
    example: 'eyJhbGciOiJIUzI1NiIs...',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;

  @ApiPropertyOptional({
    description: 'Push token of this phone, so it stops receiving pushes',
    maxLength: 512,
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  deviceToken?: string;
}
