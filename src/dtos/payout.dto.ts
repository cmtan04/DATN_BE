import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PayoutStatus } from '@/assets/enum/payment.enum';
import { Trim } from '@/common/validators/validators';
import { VIETQR_BANK_MAP } from '@/utils/vietqr-bank.util';

export class SetBankAccountDto {
  @ApiProperty({ example: '970436', description: 'VietQR bank code' })
  @Trim()
  @IsIn(Object.keys(VIETQR_BANK_MAP), { message: 'Ngân hàng không hợp lệ' })
  bankBin: string;

  @ApiProperty({ example: '0123456789' })
  @Trim()
  @Matches(/^[0-9A-Za-z]{6,19}$/, {
    message: 'Số tài khoản phải gồm 6 đến 19 chữ số hoặc chữ cái',
  })
  accountNumber: string;

  @ApiProperty({ example: 'NGUYEN VAN A' })
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accountHolder: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword: string;
}

export class PayoutsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ enum: PayoutStatus })
  @IsOptional()
  @IsEnum(PayoutStatus)
  status?: PayoutStatus;
}

export class ConfirmPayoutDto {
  @ApiProperty({ description: 'claimVersion returned by the claim' })
  @IsInt()
  @Min(1)
  claimVersion: number;

  @ApiProperty({ description: 'Bank transaction reference' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  transferReference: string;
}

export class ReleasePayoutDto {
  @ApiProperty({ description: 'claimVersion returned by the claim' })
  @IsInt()
  @Min(1)
  claimVersion: number;

  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @ApiProperty({
    enum: [true],
    description: 'Explicit statement that no money was sent',
  })
  @Equals(true, { message: 'Vui lòng xác nhận tiền chưa được chuyển' })
  notTransferred: true;
}
