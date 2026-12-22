import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

@Entity('tb_owner_bank_account')
@Index('UQ_OWNER_BANK_ACCOUNT_OWNER', ['ownerId'], { unique: true })
export class TBOwnerBankAccount extends BaseEntity {
  @Column({ type: 'int', nullable: false })
  ownerId: number;

  @Column({ type: 'varchar', length: 6, nullable: false })
  bankBin: string;

  @Column({ type: 'varchar', length: 19, nullable: false })
  accountNumber: string;

  @Column({ type: 'varchar', length: 100, nullable: false })
  accountHolder: string;

  @Column({ type: 'datetime', nullable: false })
  changedAt: Date;
}
