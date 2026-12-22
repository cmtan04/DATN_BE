import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { OtpPurpose } from '@/assets/enum/user.enum';

@Entity('otp')
export class TBOTP {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_OTP_EMAIL')
  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  otp?: string;

  @Column({
    type: 'varchar',
    length: 10,
    default: OtpPurpose.RESET,
  })
  purpose: OtpPurpose;

  @Column({ type: 'boolean', default: false })
  isUsed: boolean;

  @Column({ type: 'int', default: 0, comment: 'So lan da thu ma OTP' })
  attempts: number;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ nullable: true })
  expiresAt?: Date;

  @Column({ type: 'varchar', length: 255, nullable: true, unique: true })
  resetToken?: string;

  @Column({ nullable: true })
  tokenExpiresAt?: Date;
}
