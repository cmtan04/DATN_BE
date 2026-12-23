import { OptionalNotNull, Trim } from '@/common/validators/validators';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateServiceRequestDto {
  @ApiProperty({ example: 'Wifi' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @ApiPropertyOptional({ example: 'wifi', description: 'Icon code of the CMS' })
  @OptionalNotNull()
  @Matches(/^[a-z0-9-]{1,30}$/)
  icon?: string;
}

export class UpdateServiceRequestDto {
  @ApiPropertyOptional({ example: 'Wifi' })
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ example: 'wifi', description: 'Icon code of the CMS' })
  @OptionalNotNull()
  @Matches(/^[a-z0-9-]{1,30}$/)
  icon?: string;

  @ApiPropertyOptional()
  @OptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class ServiceResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, nullable: true })
  icon: string | null;

  @ApiProperty()
  isActive: boolean;
}
