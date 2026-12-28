import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { OwnerRequestStatus } from '@assets/enum/user.enum';

@Entity('tb_user_default')
@Index('UQ_USER_EMAIL', ['email'], { unique: true })
export class TBUserDefault extends BaseEntity {
  @Column({ type: 'varchar', length: 255, nullable: false, comment: 'Email' })
  email: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    comment: 'Mat khau',
  })
  password: string;

  @Column({
    type: 'int',
    nullable: false,
    default: 0,
    comment: 'Tang khi doi mat khau de thu hoi token cu',
  })
  tokenVersion: number;

  @Column({ type: 'int', nullable: false, comment: 'Vai tro' })
  userRole: number;

  @Column({ type: 'int', nullable: false, comment: 'Trang thai' })
  status: number;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
    comment: 'Ly do khoa',
  })
  lockReason?: string | null;

  @Column({
    type: 'timestamp',
    precision: 6,
    nullable: true,
    comment: 'Thoi diem khoa',
  })
  lockedAt?: Date | null;

  @Column({
    type: 'boolean',
    default: false,
    comment: 'Trang thai xac thuc email',
  })
  isEmailVerified: boolean;

  @Column({ type: 'boolean', default: false })
  isApplyingForOwner?: boolean;

  @Column({
    type: 'int',
    nullable: false,
    default: OwnerRequestStatus.NONE,
    comment: 'Trang thai xin lam chu phong',
  })
  ownerRequestStatus: number;

  @Column({
    type: 'int',
    nullable: false,
    comment: 'ID profile cua nguoi dung',
  })
  userProfileId?: number;
}
