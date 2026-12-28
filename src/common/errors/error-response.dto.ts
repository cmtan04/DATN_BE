import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ERRORS } from './error-catalog';

export class FieldErrorDto {
  @ApiProperty({ example: 'services.0.name' })
  field: string;

  @ApiProperty({ example: 'Tên không được để trống' })
  message: string;
}

/** The body of every error response. */
export class ErrorResponseDto {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiPropertyOptional({ example: 'Not Found' })
  error?: string;

  @ApiProperty({ enum: Object.keys(ERRORS), example: 'BOOKING_NOT_FOUND' })
  code: string;

  @ApiProperty({
    description: 'A list only when code is COMMON_VALIDATION.',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Không tìm thấy đơn đặt phòng',
  })
  message: string | string[];

  @ApiPropertyOptional({
    type: [FieldErrorDto],
    description: 'Only when code is COMMON_VALIDATION.',
  })
  errors?: FieldErrorDto[];
}
