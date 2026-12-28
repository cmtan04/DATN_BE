import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  CreateLocationQuestionRequestDto,
  GetLocationQuestionsQueryDto,
  PublicQuestionDto,
  PublicQuestionsResponseDto,
} from '@/dtos/location-question.dto';
import { LocationQuestionService } from '@/services/location-question.service';

@ApiTags('Location Questions')
@ApiBearerAuth()
@Controller('location-questions')
export class LocationQuestionController {
  constructor(private readonly questions: LocationQuestionService) {}

  @Get('location/:locationId')
  @Public()
  @ApiOperation({
    summary: 'Answered questions, plus the waiting ones of the caller',
  })
  @ApiResponse({ status: 200, type: PublicQuestionsResponseDto })
  @ApiResponse({ status: 404, description: 'Location is not public' })
  public async getQuestions(
    @Param('locationId', ParseIntPipe) locationId: number,
    @Query() query: GetLocationQuestionsQueryDto,
    @User('id') userId?: number,
  ): Promise<PublicQuestionsResponseDto> {
    return await this.questions.getPublicQuestions(locationId, userId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Ask the owner a public question' })
  @ApiResponse({ status: 201, type: PublicQuestionDto })
  @ApiResponse({ status: 400, description: 'Invalid, or has contact details' })
  @ApiResponse({ status: 403, description: 'Own location' })
  @ApiResponse({ status: 404, description: 'Location is not public' })
  @ApiResponse({ status: 409, description: 'Three questions already waiting' })
  public async ask(
    @User('id') userId: number,
    @Body() payload: CreateLocationQuestionRequestDto,
  ): Promise<PublicQuestionDto> {
    return await this.questions.ask(userId, payload);
  }
}
