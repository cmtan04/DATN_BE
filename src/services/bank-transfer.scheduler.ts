import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BankTransferService } from './bank-transfer.service';

@Injectable()
export class BankTransferScheduler {
  constructor(private readonly transfers: BankTransferService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async followUp(): Promise<void> {
    await this.transfers.tick();
  }
}
