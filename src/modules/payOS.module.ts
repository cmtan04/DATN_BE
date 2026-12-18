import { PAYMENT_GATEWAY } from '@/common/interfaces/payment-gateway.interface';
import { Module } from '@nestjs/common';
import { PayOSService } from '@/services/payos.service';

@Module({
  providers: [
    PayOSService,
    { provide: PAYMENT_GATEWAY, useExisting: PayOSService },
  ],
  exports: [PayOSService, PAYMENT_GATEWAY],
})
export class PayOSModule {}
