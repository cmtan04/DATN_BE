import { NotificationType } from '@/assets/enum/notification.enum';
import type { TokenAudience } from '@/common/decorators/audience.decorator';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

@Entity('tb_notification')
@Index('IDX_NOTIFICATION_USER_READ', ['userId', 'isRead'])
@Index('IDX_NOTIFICATION_USER_CREATED', ['userId', 'createdAt'])
@Index('UQ_NOTIFICATION_USER_EVENT', ['userId', 'eventKey'], { unique: true })
export class TBNotification extends BaseEntity {
  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    comment: 'Notification title',
  })
  title: string;

  @Column({ type: 'text', nullable: false, comment: 'Notification message' })
  message: string;

  @Column({ type: 'int', nullable: false, comment: 'User ID' })
  userId: number;

  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  @Column({ type: 'varchar', length: 50, default: NotificationType.GENERAL })
  type: NotificationType;

  @Column({ type: 'varchar', length: 128, nullable: true })
  eventKey: string | null;

  /** Only on rows of the guest who made the booking. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  bookingCode: string | null;

  @Column({ type: 'int', nullable: true })
  locationId: number | null;

  /** Who may see it: the app and web, or the CMS. Both when null. */
  @Column({ type: 'varchar', length: 8, nullable: true })
  audience: TokenAudience | null;
}
