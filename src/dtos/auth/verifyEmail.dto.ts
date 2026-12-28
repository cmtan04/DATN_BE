import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';
import { NormalizeEmail, Trim } from '@/common/validators/validators';

export class VerifyEmailDto {
  @ApiProperty({ example: 'user@example.com' })
  @NormalizeEmail()
  @IsEmail()
  email: string;

  @ApiProperty({ example: '123456' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @Length(6, 6, { message: 'Mã OTP phải gồm đúng 6 chữ số!' })
  otp: string;
}
