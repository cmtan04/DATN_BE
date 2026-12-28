import {
  PASSWORD_REGEX,
  PASSWORD_RULE_MESSAGE,
} from '@/common/validators/validators';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  currentPassword: string;

  @ApiProperty({ minLength: 6, example: 'NewPassword123' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6, { message: PASSWORD_RULE_MESSAGE })
  @MaxLength(255)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_RULE_MESSAGE })
  newPassword: string;

  @ApiPropertyOptional({ example: 'NewPassword123' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  confirmPassword?: string;
}
