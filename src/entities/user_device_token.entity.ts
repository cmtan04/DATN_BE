import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export const DEVICE_PLATFORMS = ['ios', 'android', 'web'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

@Entity('tb_user_device_token')
@Index('UQ_USER_DEVICE_TOKEN_TOKEN', ['token'], { unique: true })
@Index('IDX_USER_DEVICE_TOKEN_USER', ['userId'])
export class TBUserDeviceToken extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'User ID' })
  userId: number;

  @Column({
    type: 'varchar',
    length: 512,
    nullable: false,
    comment: 'FCM/APNs device token',
  })
  token: string;

  @Column({
    type: 'varchar',
    length: 32,
    nullable: false,
    comment: 'Device platform (ios, android, web)',
  })
  platform: DevicePlatform;
}
