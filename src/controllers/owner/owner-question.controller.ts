import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  AnswerLocationQuestionRequestDto,
  GetOwnerQuestionsQueryDto,
  ManagedQuestionDto,
  OwnerQuestionsResponseDto,
} from '@/dtos/location-question.dto';
import { LocationQuestionService } from '@/services/location-question.service';

@ApiTags('Owner Questions')
@ApiBearerAuth()
@Controller('owner/questions')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerQuestionController {
  constructor(private readonly questions: LocationQuestionService) {}

  @Get()
  @ApiOperation({ summary: 'Questions about the locations of the owner' })
  @ApiResponse({ status: 200, type: OwnerQuestionsResponseDto })
  public async getQuestions(
    @User('id') ownerId: number,
    @Query() query: GetOwnerQuestionsQueryDto,
  ): Promise<OwnerQuestionsResponseDto> {
    return await this.questions.getOwnerQuestions(ownerId, query);
  }

  @Patch(':id/answer')
  @ApiOperation({ summary: 'Answer a question or edit the answer' })
  @ApiResponse({ status: 200, type: ManagedQuestionDto })
  @ApiResponse({ status: 400, description: 'Invalid, or has contact details' })
  @ApiResponse({ status: 403, description: 'Location of another owner' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Hidden by the admin' })
  public async answer(
    @User('id') ownerId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() payload: AnswerLocationQuestionRequestDto,
  ): Promise<ManagedQuestionDto> {
    return await this.questions.answer(ownerId, id, payload);
  }
}
