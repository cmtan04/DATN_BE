import { Module } from '@nestjs/common';
import { SupportController } from '@/controllers/support.controller';
import { SupportService } from '@/services/support.service';
import { MailModule } from './mail.module';

@Module({
  imports: [MailModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
