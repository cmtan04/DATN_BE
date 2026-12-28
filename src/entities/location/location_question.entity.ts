import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

/** A public question to the owner of a location, with at most one answer. */
@Entity('tb_location_question')
@Index('idx_location_question_location', [
  'locationId',
  'isHidden',
  'answeredAt',
])
@Index('idx_location_question_user', ['userId', 'locationId'])
export class TBLocationQuestion extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'ID địa điểm' })
  locationId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID người hỏi' })
  userId: number;

  @Column({ type: 'varchar', length: 500, nullable: false })
  content: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  answer?: string | null;

  @Column({
    type: 'datetime',
    nullable: true,
    comment: 'Lần trả lời đầu, không đổi khi sửa',
  })
  answeredAt?: Date | null;

  @Column({
    type: 'boolean',
    nullable: false,
    default: false,
    comment: 'Bị Quản trị viên ẩn',
  })
  isHidden: boolean;
}
