import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { AdminModerationService } from '@/services/admin/admin-moderation.service';
import {
  AdminLocationTypeDto,
  AdminRefundsQueryDto,
  AdminResolveReviewReportDto,
  AdminReviewReportsQueryDto,
  AdminUpdateLocationStatusDto,
  AdminUpdateLocationTypeDto,
  AdminUpdateRefundDto,
} from '@/dtos/admin/moderation.dto';

@ApiTags('Admin Moderation & Refunds')
@ApiBearerAuth()
@Controller('admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminModerationController {
  constructor(private readonly moderationService: AdminModerationService) {}

  @Patch('locations/:id/status')
  public async updateLocationStatus(
    @Param('id', ParseIntPipe) locationId: number,
    @Body() payload: AdminUpdateLocationStatusDto,
  ) {
    return await this.moderationService.updateLocationStatus(
      locationId,
      payload,
    );
  }

  @Post('location-types')
  public async createLocationType(@Body() payload: AdminLocationTypeDto) {
    return await this.moderationService.createLocationType(payload);
  }

  @Patch('location-types/:id')
  public async updateLocationType(
    @Param('id', ParseIntPipe) id: number,
    @Body() payload: AdminUpdateLocationTypeDto,
  ) {
    return await this.moderationService.updateLocationType(id, payload);
  }

  @Delete('location-types/:id')
  public async deleteLocationType(@Param('id', ParseIntPipe) id: number) {
    return await this.moderationService.deleteLocationType(id);
  }

  @Get('review-reports')
  public async getReviewReports(@Query() query: AdminReviewReportsQueryDto) {
    return await this.moderationService.getReviewReports(query);
  }

  @Patch('review-reports/:id')
  public async resolveReviewReport(
    @Param('id', ParseIntPipe) reportId: number,
    @Body() payload: AdminResolveReviewReportDto,
  ) {
    return await this.moderationService.resolveReviewReport(reportId, payload);
  }

  @Get('refunds')
  public async getRefunds(@Query() query: AdminRefundsQueryDto) {
    return await this.moderationService.getRefunds(query);
  }

  @Patch('refunds/:id')
  public async updateRefundStatus(
    @Param('id', ParseIntPipe) refundId: number,
    @Body() payload: AdminUpdateRefundDto,
    @User('id') adminId: number,
  ) {
    return await this.moderationService.updateRefundStatus(
      refundId,
      payload,
      adminId,
    );
  }
}
