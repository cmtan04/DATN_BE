import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BankTransferKind } from '@/assets/enum/payment.enum';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { BankTransferService } from '@/services/bank-transfer.service';
import { AdminBookingService } from '@/services/admin/admin-booking.service';
import { AdminModerationService } from '@/services/admin/admin-moderation.service';
import {
  AdminLocationTypeDto,
  AdminRefundsQueryDto,
  AdminResolveReviewReportDto,
  AdminReviewReportsQueryDto,
  AdminUpdateLocationStatusDto,
  AdminUpdateLocationTypeDto,
  AdminUpdateRefundDto,
  ReleaseManualRefundDto,
  RequestBankUpdateDto,
} from '@/dtos/admin/moderation.dto';

@ApiTags('Admin Moderation & Refunds')
@ApiBearerAuth()
@Controller('admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminModerationController {
  constructor(
    private readonly moderationService: AdminModerationService,
    private readonly transfers: BankTransferService,
    private readonly bookings: AdminBookingService,
  ) {}

  @Patch('locations/:id/status')
  public async updateLocationStatus(
    @Param('id', ParseIntPipe) locationId: number,
    @User('id') adminId: number,
    @Body() payload: AdminUpdateLocationStatusDto,
  ) {
    return await this.bookings.updateLocationStatus(
      locationId,
      payload,
      adminId,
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

  @Post('refunds/:id/manual-claim')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hold a refund BEFORE paying it by hand (blocks auto approval)',
  })
  public async claimManualRefund(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
  ) {
    await this.transfers.assertNoLiveTransfer(BankTransferKind.REFUND, id);
    return await this.moderationService.claimManualRefund(id, adminId);
  }

  @Post('refunds/:id/manual-release')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Give a held refund back; only if nothing was sent',
  })
  public async releaseManualRefund(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ReleaseManualRefundDto,
  ) {
    void payload; // the DTO already insists on notTransferred: true
    return await this.moderationService.releaseManualRefund(id, adminId);
  }

  @Post('refunds/:id/request-bank-update')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask the guest to enter the bank account again' })
  public async requestBankUpdate(
    @Param('id', ParseIntPipe) id: number,
    @Body() payload: RequestBankUpdateDto,
  ) {
    return await this.moderationService.requestBankUpdate(id, payload.reason);
  }

  @Post('refunds/:id/cancel-bank-update')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw a request sent to the guest' })
  public async cancelBankUpdate(@Param('id', ParseIntPipe) id: number) {
    return await this.moderationService.cancelBankUpdate(id);
  }

  @Patch('refunds/:id')
  @ApiOperation({
    summary: 'Reject a refund, or record a manual transfer already claimed',
  })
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
