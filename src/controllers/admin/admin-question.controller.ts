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
import {
  GetAdminQuestionsQueryDto,
  ManagedQuestionDto,
  ManagedQuestionsResponseDto,
  UpdateLocationQuestionVisibilityRequestDto,
} from '@/dtos/location-question.dto';
import { LocationQuestionService } from '@/services/location-question.service';

@ApiTags('Admin Questions')
@ApiBearerAuth()
@Controller('admin/location-questions')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminQuestionController {
  constructor(private readonly questions: LocationQuestionService) {}

  @Get()
  @ApiOperation({ summary: 'Search all questions, waiting and hidden too' })
  @ApiResponse({ status: 200, type: ManagedQuestionsResponseDto })
  public async getQuestions(
    @Query() query: GetAdminQuestionsQueryDto,
  ): Promise<ManagedQuestionsResponseDto> {
    return await this.questions.getAdminQuestions(query);
  }

  @Patch(':id/visibility')
  @ApiOperation({ summary: 'Hide a question or show it again' })
  @ApiResponse({ status: 200, type: ManagedQuestionDto })
  @ApiResponse({ status: 404, description: 'Not found' })
  public async setVisibility(
    @Param('id', ParseIntPipe) id: number,
    @Body() { isHidden }: UpdateLocationQuestionVisibilityRequestDto,
  ): Promise<ManagedQuestionDto> {
    return await this.questions.setHidden(id, isHidden);
  }
}
