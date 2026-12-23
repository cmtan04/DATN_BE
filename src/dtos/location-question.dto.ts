import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_INT, Trim } from '@/common/validators/validators';

const QueryBoolean = () =>
  Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );

export class CreateLocationQuestionRequestDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  locationId: number;

  @ApiProperty({
    example: 'Phòng có bếp không ạ?',
    maxLength: 500,
    description: 'No phone number, email or link',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  content: string;
}

export class AnswerLocationQuestionRequestDto {
  @ApiProperty({
    example: 'Có, bếp đủ dụng cụ.',
    maxLength: 1000,
    description: 'No phone number, email or link',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  answer: string;
}

export class UpdateLocationQuestionVisibilityRequestDto {
  @ApiProperty()
  @IsBoolean()
  isHidden: boolean;
}

export class GetLocationQuestionsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class GetOwnerQuestionsQueryDto extends GetLocationQuestionsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId?: number;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  answered?: boolean;
}

export class GetAdminQuestionsQueryDto extends GetLocationQuestionsQueryDto {
  @ApiPropertyOptional({ description: 'Question, answer or location name' })
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @QueryBoolean()
  @IsBoolean()
  isHidden?: boolean;
}

export class QuestionAskerDto {
  @ApiProperty({ type: String, nullable: true })
  fullName: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;
}

class QuestionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  content: string;

  @ApiProperty({ type: String, nullable: true })
  answer: string | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'First answer; later edits do not change it',
  })
  answeredAt: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: () => QuestionAskerDto })
  asker: QuestionAskerDto;
}

export class PublicQuestionDto extends QuestionDto {
  @ApiProperty({ description: 'Asked by the caller' })
  isMine: boolean;
}

export class ManagedQuestionDto extends QuestionDto {
  @ApiProperty()
  locationId: number;

  @ApiProperty({ type: String, nullable: true })
  locationName: string | null;

  @ApiProperty()
  isHidden: boolean;
}

class PageMetaDto {
  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  total: number;

  @ApiProperty()
  totalPages: number;
}

export class PublicQuestionsResponseDto {
  @ApiProperty({ type: () => [PublicQuestionDto] })
  data: PublicQuestionDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta: PageMetaDto;
}

export class ManagedQuestionsResponseDto {
  @ApiProperty({ type: () => [ManagedQuestionDto] })
  data: ManagedQuestionDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta: PageMetaDto;
}

export class OwnerQuestionsResponseDto extends ManagedQuestionsResponseDto {
  @ApiProperty({ description: 'Of all locations, hidden ones left out' })
  unansweredCount: number;
}
