import { PayoutStatus } from '@/assets/enum/payment.enum';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export interface PayoutHistoryEntry {
  action: 'CLAIM' | 'RELEASE' | 'CONFIRM';
  claimVersion: number;
  adminId: number;
  at: string;
  bankBin: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  reason: string | null;
}

@Entity('tb_owner_payout')
@Index('UQ_OWNER_PAYOUT_BOOKING', ['bookingId'], { unique: true })
@Index('UQ_OWNER_PAYOUT_REFERENCE', ['transferReference'], { unique: true })
@Index('IDX_OWNER_PAYOUT_OWNER_STATUS', ['ownerId', 'status'])
@Index('IDX_OWNER_PAYOUT_STATUS_CREATED', ['status', 'createdAt'])
export class TBOwnerPayout extends BaseEntity {
  @Column({ type: 'int', nullable: false })
  bookingId: number;

  @Column({ type: 'int', nullable: false })
  ownerId: number;

  @Column({ type: 'int', nullable: false })
  amount: number;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: false,
    default: PayoutStatus.PENDING,
  })
  status: PayoutStatus;

  @Column({ type: 'int', nullable: false, default: 0 })
  claimVersion: number;

  @Column({ type: 'int', nullable: true })
  claimedBy: number | null;

  @Column({ type: 'datetime', nullable: true })
  claimedAt: Date | null;

  // Copy of the owner's account at claim time: where the money really goes.
  @Column({ type: 'varchar', length: 6, nullable: true })
  bankBin: string | null;

  @Column({ type: 'varchar', length: 19, nullable: true })
  accountNumber: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  accountHolder: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  transferReference: string | null;

  @Column({ type: 'int', nullable: true })
  paidBy: number | null;

  @Column({ type: 'datetime', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'json', nullable: false })
  history: PayoutHistoryEntry[];
}
