import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BankTransferKind } from '@/assets/enum/payment.enum';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  ConfirmPayoutDto,
  PayoutsQueryDto,
  ReleasePayoutDto,
} from '@/dtos/payout.dto';
import { BankTransferService } from '@/services/bank-transfer.service';
import { PayoutService } from '@/services/payout.service';

@ApiTags('Admin Payouts')
@ApiBearerAuth()
@Controller('admin/payouts')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminPayoutController {
  constructor(
    private readonly payouts: PayoutService,
    private readonly transfers: BankTransferService,
  ) {}

  @Get()
  public async list(@Query() query: PayoutsQueryDto) {
    return this.payouts.getAdminPayouts(query);
  }

  @Get(':id')
  public async detail(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
  ) {
    return this.payouts.getAdminPayout(id, adminId);
  }

  @Post(':id/claim')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Fix the destination account. Call this BEFORE sending money.',
  })
  public async claim(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
  ) {
    await this.transfers.assertNoLiveTransfer(
      BankTransferKind.OWNER_PAYOUT,
      id,
    );
    return this.payouts.claim(id, adminId);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record that the money was sent' })
  public async confirm(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ConfirmPayoutDto,
  ) {
    return this.payouts.confirm(id, adminId, payload);
  }

  @Post(':id/release')
  @HttpCode(200)
  @ApiOperation({ summary: 'Return to the queue; only if no money was sent' })
  public async release(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: ReleasePayoutDto,
  ) {
    return this.payouts.release(id, adminId, payload);
  }
}
