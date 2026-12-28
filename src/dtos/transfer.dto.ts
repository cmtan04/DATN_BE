import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim } from '@/common/validators/validators';
import { RECEIVING_BANK_BINS } from '@/utils/vietqr-bank.util';

export class ApproveTransferDto {
  @ApiProperty({ description: 'From the row or preview the admin looked at' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  fingerprint: string;
}

export class ApproveRefundDto extends ApproveTransferDto {
  @ApiPropertyOptional({
    description: 'Only when the guest typed a bank that was not recognised',
  })
  @IsOptional()
  @IsIn(RECEIVING_BANK_BINS, { message: 'Ngân hàng không hợp lệ' })
  bankBin?: string;
}

export class ApproveAllDto extends ApproveTransferDto {
  @ApiProperty({ type: [Number], minItems: 1, maxItems: 200 })
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];
}

export class ResolveTransferDto {
  @ApiProperty({ enum: ['SENT', 'NOT_SENT'] })
  @IsIn(['SENT', 'NOT_SENT'])
  outcome: 'SENT' | 'NOT_SENT';

  @ApiPropertyOptional({ description: 'Required when outcome is SENT' })
  @ValidateIf(({ outcome }: ResolveTransferDto) => outcome === 'SENT')
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  transferReference?: string;

  @ApiProperty({ description: 'What was checked on payOS' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note: string;
}
