import { Column, Entity, Index } from 'typeorm';
import { UnlockRequestStatus } from '@/assets/enum/location.enum';
import { BaseEntity } from '../base.entity';

/** An owner asking the admin to unlock a location; one may wait at a time. */
@Entity('tb_location_unlock_request')
@Index('idx_location_unlock_request_location', ['locationId', 'status'])
@Index('idx_location_unlock_request_status', ['status', 'createdAt'])
export class TBLocationUnlockRequest extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'ID địa điểm' })
  locationId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID chủ cơ sở đã gửi' })
  ownerId: number;

  @Column({ type: 'varchar', length: 1000, nullable: false })
  message: string;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: false,
    default: UnlockRequestStatus.PENDING,
  })
  status: UnlockRequestStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  rejectReason: string | null;

  @Column({ type: 'int', nullable: true, comment: 'ID Quản trị viên xử lý' })
  decidedBy: number | null;

  @Column({ type: 'timestamp', precision: 6, nullable: true })
  decidedAt: Date | null;
}
