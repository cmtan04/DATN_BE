import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('tb_location_review')
@Index('UQ_location_review_booking', ['bookingId'], { unique: true })
@Index('idx_location_review_location_hidden', ['locationId', 'isHidden'])
@Index('idx_location_review_user', ['userId'])
export class TBLocationReview extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'ID nguoi danh gia' })
  userId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID dia diem' })
  locationId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID don dat cho' })
  bookingId: number;

  @Column({ type: 'int', nullable: false, comment: 'Diem danh gia (1-5)' })
  rating: number;

  @Column({
    type: 'text',
    nullable: true,
    comment: 'Noi dung nhan xet cua khach',
  })
  comment?: string | null;

  @Column({
    type: 'text',
    nullable: true,
    comment: 'Phan hoi cua chu co so',
  })
  ownerReply?: string | null;

  @Column({
    type: 'datetime',
    nullable: true,
    comment: 'Thoi diem chu co so phan hoi',
  })
  repliedAt?: Date | null;

  @Column({
    type: 'boolean',
    nullable: false,
    default: false,
    comment: 'Trang thai an danh gia boi Admin',
  })
  isHidden: boolean;
}
