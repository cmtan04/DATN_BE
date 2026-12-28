import { PAYMENT_GATEWAY } from '@/common/interfaces/payment-gateway.interface';
import { PAYOUT_GATEWAY } from '@/common/interfaces/payout-gateway.interface';
import { Module } from '@nestjs/common';
import { PayosPayoutService } from '@/services/payos-payout.service';
import { PayOSService } from '@/services/payos.service';

@Module({
  providers: [
    PayOSService,
    { provide: PAYMENT_GATEWAY, useExisting: PayOSService },
    PayosPayoutService,
    { provide: PAYOUT_GATEWAY, useExisting: PayosPayoutService },
  ],
  exports: [PayOSService, PAYMENT_GATEWAY, PAYOUT_GATEWAY],
})
export class PayOSModule {}
