import {
  BankTransferKind,
  BankTransferStatus,
} from '@/assets/enum/payment.enum';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

/** One approval of one automatic transfer. Written before any money moves. */
@Entity('tb_bank_transfer')
@Index('UQ_BANK_TRANSFER_LOCK', ['lockKey'], { unique: true })
@Index('UQ_BANK_TRANSFER_REFERENCE', ['referenceId'], { unique: true })
@Index('UQ_BANK_TRANSFER_GATEWAY', ['gatewayId'], { unique: true })
@Index('IDX_BANK_TRANSFER_SOURCE', ['kind', 'sourceId'])
@Index('IDX_BANK_TRANSFER_STATUS', ['status', 'lastCheckedAt'])
export class TBBankTransfer extends BaseEntity {
  @Column({ type: 'varchar', length: 20, nullable: false })
  kind: BankTransferKind;

  @Column({ type: 'int', nullable: false })
  sourceId: number;

  @Column({ type: 'int', nullable: false })
  attempt: number;

  /** `<kind>:<sourceId>` while running and after success; NULL once FAILED. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  lockKey: string | null;

  @Column({ type: 'varchar', length: 40, nullable: false })
  referenceId: string;

  @Column({ type: 'varchar', length: 36, nullable: false })
  idempotencyKey: string;

  @Column({ type: 'int', nullable: false })
  amount: number;

  @Column({ type: 'varchar', length: 6, nullable: false })
  bankBin: string;

  @Column({ type: 'varchar', length: 19, nullable: false })
  accountNumber: string;

  @Column({ type: 'varchar', length: 100, nullable: false })
  accountHolder: string;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: false,
    default: BankTransferStatus.QUEUED,
  })
  status: BankTransferStatus;

  @Column({ type: 'int', nullable: false, default: 0 })
  sendCount: number;

  @Column({ type: 'datetime', nullable: true })
  sentAt: Date | null;

  /** Which payout channel received it; not a secret. */
  @Column({ type: 'varchar', length: 12, nullable: true })
  channel: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  gatewayId: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  bankReference: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  recipientName: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  errorMessage: string | null;

  @Column({ type: 'int', nullable: false })
  approvedBy: number;

  @Column({ type: 'datetime', nullable: true })
  lastCheckedAt: Date | null;

  /** Set when an admin must look at it; from then on it is never resent. */
  @Column({ type: 'datetime', nullable: true })
  alertedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  resolvedBy: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  resolveNote: string | null;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date | null;
}
