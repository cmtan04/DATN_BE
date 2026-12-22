import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

export const DEVICE_PLATFORMS = ['ios', 'android', 'web'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];
export const DEVICE_PUSH_PROVIDERS = ['legacy', 'fcm'] as const;
export type DevicePushProvider = (typeof DEVICE_PUSH_PROVIDERS)[number];

@Entity('tb_user_device_token')
@Index('UQ_USER_DEVICE_TOKEN_TOKEN', ['token'], { unique: true })
@Index('IDX_USER_DEVICE_TOKEN_USER', ['userId'])
export class TBUserDeviceToken extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'User ID' })
  userId: number;

  @Column({
    type: 'varchar',
    length: 512,
    collation: 'utf8mb4_0900_bin',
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

  @Column({ type: 'varchar', length: 16, default: 'legacy' })
  provider: DevicePushProvider;

  @Column({ type: 'int', unsigned: true, default: 1 })
  registrationVersion: number;
}
