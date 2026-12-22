import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { OwnerApplicationStatus } from '@/assets/enum/user.enum';

@Entity('tb_owner_application')
@Index('IDX_OWNER_APP_USER_STATUS', ['userId', 'status'])
export class TBOwnerApplication extends BaseEntity {
  @Column({ type: 'int', nullable: false })
  userId: number;

  @Column({ type: 'varchar', length: 255, nullable: false })
  businessName: string;

  @Column({ type: 'varchar', length: 500, nullable: false })
  businessAddress: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  identityDocUrl?: string | null;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: false,
    default: OwnerApplicationStatus.PENDING,
  })
  status: OwnerApplicationStatus;

  @Column({ type: 'text', nullable: true })
  rejectReason?: string | null;

  @Column({ type: 'int', nullable: true })
  reviewedBy?: number | null;

  @Column({ type: 'timestamp', nullable: true })
  reviewedAt?: Date | null;
}
