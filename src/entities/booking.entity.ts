import {
  BookingStatus,
  BookingType,
  NoShowState,
} from '@assets/enum/payment.enum';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

@Entity('tb_booking')
@Index('idx_booking_location_status_time', [
  'locationId',
  'status',
  'startTime',
  'endTime',
])
@Index('idx_booking_status_hold_expires', ['status', 'holdExpiresAt'])
export class TBBooking extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'ID nguoi dat phong' })
  userId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID dia diem' })
  locationId: number;

  @Column({
    type: 'varchar',
    length: 32,
    nullable: false,
    comment: 'Ma dat phong',
    unique: true,
  })
  bookingCode: string;

  @Column({
    type: 'enum',
    enum: BookingType,
    nullable: false,
    default: BookingType.NIGHTLY,
    comment: 'Hinh thuc thue: HOURLY hoac NIGHTLY',
  })
  bookingType: BookingType;

  @Column({ type: 'date', nullable: false, comment: 'Ngay bat dau dat phong' })
  startDate: Date;

  @Column({ type: 'date', nullable: false, comment: 'Ngay ket thuc dat phong' })
  endDate: Date;

  @Column({
    type: 'datetime',
    nullable: true,
    comment: 'Thoi diem bat dau chinh xac',
  })
  startTime?: Date | null;

  @Column({
    type: 'datetime',
    nullable: true,
    comment: 'Thoi diem ket thuc chinh xac',
  })
  endTime?: Date | null;

  @Column({ type: 'int', nullable: false, comment: 'So phong da dat' })
  roomNumber: number;

  @Column({ type: 'text', nullable: true })
  note?: string;

  @Column({
    type: 'int',
    nullable: false,
    default: BookingStatus.CREATED,
  })
  status: BookingStatus;

  @Column({ type: 'datetime', nullable: true })
  holdExpiresAt: Date | null;

  @Column({ type: 'int', nullable: true })
  quotedDepositAmount: number | null;

  @Column({ type: 'int', nullable: false, comment: 'Tong tien VND' })
  totalAmount: number;

  @Column({ type: 'varchar', length: 3, nullable: false, default: 'vnd' })
  currency: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  qrTicketToken: string | null;

  @Column({ type: 'datetime', nullable: true })
  checkedInAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  checkedOutAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  cancelledAt: Date | null;

  /** The guest, or an admin when it differs from userId; null: the system. */
  @Column({ type: 'int', nullable: true })
  cancelledBy: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  cancelReason: string | null;

  /** Only set while status is NO_SHOW. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  noShowState: NoShowState | null;

  @Column({ type: 'datetime', nullable: true })
  noShowAt: Date | null;

  /** Owner who reported it; null when closed by the system: no share then. */
  @Column({ type: 'int', nullable: true })
  noShowBy: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  arrivalNote: string | null;

  @Column({ type: 'int', nullable: true })
  noShowDecidedBy: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  noShowDecisionNote: string | null;
}
