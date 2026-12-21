import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Public } from '@/common/decorators/public.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBReviewReport } from '@/entities/location/review_report.entity';
import { LocationReviewService } from '@/services/location-review.service';
import {
  CreateLocationReviewRequestDto,
  GetLocationReviewsQueryDto,
  GetLocationReviewsResponseDto,
  ReplyLocationReviewRequestDto,
  ReportLocationReviewRequestDto,
  UpdateLocationReviewVisibilityRequestDto,
} from '@/dtos/location-review.dto';

@ApiTags('Location Reviews')
@Controller('location-reviews')
export class LocationReviewController {
  constructor(private readonly locationReviewService: LocationReviewService) {}

  @Get('location/:locationId')
  @Public()
  public async getLocationReviews(
    @Param('locationId', ParseIntPipe) locationId: number,
    @Query() query: GetLocationReviewsQueryDto,
  ): Promise<GetLocationReviewsResponseDto> {
    return await this.locationReviewService.getLocationReviews(
      locationId,
      query,
    );
  }

  @Post()
  @ApiBearerAuth()
  public async createReview(
    @User('id') userId: number,
    @Body() payload: CreateLocationReviewRequestDto,
  ): Promise<TBLocationReview> {
    return await this.locationReviewService.createReview(userId, payload);
  }

  @Patch(':id/reply')
  @ApiBearerAuth()
  @Role(UserRole.OWNER)
  @Audience('cms')
  public async replyReview(
    @User('id') ownerId: number,
    @Param('id', ParseIntPipe) reviewId: number,
    @Body() payload: ReplyLocationReviewRequestDto,
  ): Promise<TBLocationReview> {
    return await this.locationReviewService.replyReview(
      ownerId,
      reviewId,
      payload,
    );
  }

  @Post(':id/report')
  @ApiBearerAuth()
  public async reportReview(
    @User('id') reporterId: number,
    @Param('id', ParseIntPipe) reviewId: number,
    @Body() payload: ReportLocationReviewRequestDto,
  ): Promise<TBReviewReport> {
    return await this.locationReviewService.reportReview(
      reporterId,
      reviewId,
      payload,
    );
  }

  @Patch(':id/visibility')
  @ApiBearerAuth()
  @Role(UserRole.ADMIN)
  @Audience('cms')
  public async updateVisibility(
    @Param('id', ParseIntPipe) reviewId: number,
    @Body() payload: UpdateLocationReviewVisibilityRequestDto,
  ): Promise<TBLocationReview> {
    return await this.locationReviewService.updateVisibility(reviewId, payload);
  }
}
