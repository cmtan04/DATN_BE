import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import { CredentialThrottle } from '@/common/throttle.config';
import { PayoutsQueryDto, SetBankAccountDto } from '@/dtos/payout.dto';
import { PayoutService } from '@/services/payout.service';

@ApiTags('Owner Payouts')
@ApiBearerAuth()
@Controller('owner')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerPayoutController {
  constructor(private readonly payouts: PayoutService) {}

  @Get('bank-account')
  @ApiOperation({ summary: 'Masked account that receives payouts, or null' })
  public async getBankAccount(@User('id') ownerId: number) {
    return this.payouts.getBankAccount(ownerId);
  }

  @Put('bank-account')
  @CredentialThrottle()
  @ApiOperation({ summary: 'Set the payout account; needs the password' })
  public async setBankAccount(
    @User('id') ownerId: number,
    @Body() payload: SetBankAccountDto,
  ) {
    return this.payouts.setBankAccount(ownerId, payload);
  }

  @Get('payouts')
  public async getPayouts(
    @User('id') ownerId: number,
    @Query() query: PayoutsQueryDto,
  ) {
    return this.payouts.getOwnerPayouts(ownerId, query);
  }
}
