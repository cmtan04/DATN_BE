import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@/common/decorators/public.decorator';
import {
  getBankNameByBin,
  RECEIVING_BANK_BINS,
} from '@/utils/vietqr-bank.util';

const BANKS = RECEIVING_BANK_BINS.map((bin) => ({
  bin,
  name: getBankNameByBin(bin),
})).sort((a, b) => a.name.localeCompare(b.name));

@ApiTags('Banks')
@Controller('banks')
export class BankController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Banks that can receive refunds and payouts' })
  public list() {
    return BANKS;
  }
}
