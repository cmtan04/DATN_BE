import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimRequired = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const trimOptional = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

export class SupportContactDto {
  @ApiProperty({ example: 'Nguyễn Minh Ánh' })
  @Transform(trimRequired)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ example: 'guest@example.com' })
  @Transform(trimRequired)
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '0912345678' })
  @Transform(trimOptional)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'D3VS750HJP' })
  @Transform(trimOptional)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  bookingCode?: string;

  @ApiProperty({ example: 'Thanh toán & VietQR' })
  @Transform(trimRequired)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  topic: string;

  @ApiProperty({ example: 'Tôi đã chuyển khoản nhưng đơn chưa cập nhật.' })
  @Transform(trimRequired)
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(2000)
  message: string;
}
