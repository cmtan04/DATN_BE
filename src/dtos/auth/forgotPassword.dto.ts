import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PASSWORD_REGEX,
  PASSWORD_RULE_MESSAGE,
  Trim,
} from '@/common/validators/validators';

export class ResetPasswordDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  resetToken: string;

  @ApiProperty({ example: 'NewPassword123', minLength: 6 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MinLength(6, { message: PASSWORD_RULE_MESSAGE })
  @MaxLength(255)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_RULE_MESSAGE })
  password: string;
}
