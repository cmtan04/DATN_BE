import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { runOnTransactionCommit } from 'typeorm-transactional';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { MailService } from './mail.service';

const TRANSACTION_EMAIL_REQUESTED = 'mail.transaction-requested';

export interface TransactionEmail {
  userId: number;
  subject: string;
  /** Plain text, one paragraph each. */
  lines: string[];
}

export const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

@Injectable()
export class TransactionEmailService {
  private readonly logger = new Logger(TransactionEmailService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly events: EventEmitter2,
  ) {}

  /** Sends once the surrounding transaction commits. */
  public stage(email: TransactionEmail): void {
    runOnTransactionCommit(() => {
      this.events.emit(TRANSACTION_EMAIL_REQUESTED, email);
    });
  }

  @OnEvent(TRANSACTION_EMAIL_REQUESTED, { async: true })
  public async send(email: TransactionEmail): Promise<void> {
    try {
      const user = await this.dataSource.manager.findOne(TBUserDefault, {
        select: { id: true, email: true },
        where: { id: email.userId },
      });
      if (!user) return;
      await this.mail.sendMail(
        user.email,
        email.subject,
        email.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(''),
      );
    } catch {
      this.logger.error('Could not send email to user ' + email.userId);
    }
  }
}
