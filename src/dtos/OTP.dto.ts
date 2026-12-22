import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import { OtpPurpose } from '@/assets/enum/user.enum';
import { NormalizeEmail, Trim } from '@/common/validators/validators';

export class OtpRequestDto {
  @ApiProperty({ example: 'caotancaotan2206@gmail.com' })
  @NormalizeEmail()
  @IsEmail({}, { message: 'Vui lòng cung cấp email hợp lệ!' })
  email: string;

  @ApiPropertyOptional({
    enum: OtpPurpose,
    default: OtpPurpose.RESET,
  })
  @IsOptional()
  @IsEnum(OtpPurpose)
  purpose?: OtpPurpose;
}

export class VerifyOtpDto extends OtpRequestDto {
  @ApiProperty({ example: '123456' })
  @Trim()
  @IsString({ message: 'Mã OTP phải là một chuỗi hợp lệ!' })
  otp: string;
}

export class VerifyResetTokenDto {
  @ApiProperty()
  @IsString({ message: 'Mã token xác thực phải là một chuỗi hợp lệ!' })
  resetToken: string;
}
