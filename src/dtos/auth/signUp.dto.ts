import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PASSWORD_REGEX,
  PASSWORD_RULE_MESSAGE,
  PHONE_REGEX,
  PHONE_RULE_MESSAGE,
  NormalizeEmail,
  Trim,
} from '@/common/validators/validators';

export class SignUpRequestDto {
  @ApiProperty({ example: 'user@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: 'Password123', minLength: 6 })
  @IsString()
  @IsNotEmpty()
  @MinLength(6, { message: PASSWORD_RULE_MESSAGE })
  @MaxLength(255)
  @Matches(PASSWORD_REGEX, { message: PASSWORD_RULE_MESSAGE })
  password: string;

  @ApiProperty({ example: 'Nguyen Van A' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName: string;

  @ApiProperty({ example: '0912345678' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(PHONE_REGEX, { message: PHONE_RULE_MESSAGE })
  phoneNumber: string;
}

export class SignUpResponseDto {
  @ApiProperty({ example: 'Sign up successfully' })
  message: string;
}
