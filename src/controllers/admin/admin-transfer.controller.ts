import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BankTransferKind } from '@/assets/enum/payment.enum';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  ApproveAllDto,
  ApproveRefundDto,
  ApproveTransferDto,
  ResolveTransferDto,
} from '@/dtos/transfer.dto';
import { BankTransferService } from '@/services/bank-transfer.service';

const { REFUND, OWNER_PAYOUT } = BankTransferKind;

@ApiTags('Admin Automatic Transfers')
@ApiBearerAuth()
@Controller('admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminTransferController {
  constructor(private readonly transfers: BankTransferService) {}

  @Get('transfers/balance')
  @ApiOperation({ summary: 'Balance of the payout channel' })
  public async balance() {
    return this.transfers.getBalance();
  }

  @Post('transfers/:id/resolve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Decide an unclear transfer after checking it on payOS',
  })
  public async resolve(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ResolveTransferDto,
  ) {
    return this.transfers.resolve(id, adminId, payload);
  }

  @Post('transfers/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a transfer that was never sent' })
  public async cancel(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
  ) {
    return this.transfers.cancel(id, adminId);
  }

  @Get('refunds/approval-preview')
  @ApiOperation({ summary: 'What approving every waiting refund would pay' })
  public async previewRefunds() {
    return this.transfers.preview(REFUND);
  }

  @Post('refunds/approve-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve exactly the refunds of the preview' })
  public async approveAllRefunds(
    @User('id') adminId: number,
    @Body() payload: ApproveAllDto,
  ) {
    return this.transfers.approveAll(REFUND, adminId, payload);
  }

  @Post('refunds/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve one refund; the money is sent right away' })
  public async approveRefund(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ApproveRefundDto,
  ) {
    return this.transfers.approveRefund(id, adminId, payload);
  }

  @Get('refunds/:id/transfers')
  @ApiOperation({ summary: 'Automatic transfer attempts of a refund' })
  public async refundTransfers(@Param('id', ParseIntPipe) id: number) {
    return this.transfers.getTransfers(REFUND, id);
  }

  @Get('payouts/approval-preview')
  @ApiOperation({ summary: 'What approving every waiting payout would pay' })
  public async previewPayouts() {
    return this.transfers.preview(OWNER_PAYOUT);
  }

  @Post('payouts/approve-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve exactly the payouts of the preview' })
  public async approveAllPayouts(
    @User('id') adminId: number,
    @Body() payload: ApproveAllDto,
  ) {
    return this.transfers.approveAll(OWNER_PAYOUT, adminId, payload);
  }

  @Post('payouts/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve one payout; the money is sent right away' })
  public async approvePayout(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ApproveTransferDto,
  ) {
    return this.transfers.approvePayout(id, adminId, payload.fingerprint);
  }

  @Get('payouts/:id/transfers')
  @ApiOperation({ summary: 'Automatic transfer attempts of a payout' })
  public async payoutTransfers(@Param('id', ParseIntPipe) id: number) {
    return this.transfers.getTransfers(OWNER_PAYOUT, id);
  }
}
