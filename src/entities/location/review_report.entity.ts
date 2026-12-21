import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

export enum ReviewReportStatus {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  DISMISSED = 'DISMISSED',
}

@Entity('tb_review_report')
@Index('UQ_review_report_review_reporter', ['reviewId', 'reporterId'], {
  unique: true,
})
@Index('idx_review_report_status', ['status'])
export class TBReviewReport extends BaseEntity {
  @Column({ type: 'int', nullable: false, comment: 'ID danh gia bi bao cao' })
  reviewId: number;

  @Column({ type: 'int', nullable: false, comment: 'ID nguoi bao cao' })
  reporterId: number;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: false,
    comment: 'Ly do bao cao',
  })
  reason: string;

  @Column({
    type: 'varchar',
    length: 32,
    nullable: false,
    default: ReviewReportStatus.PENDING,
    comment: 'Trang thai xu ly bao cao',
  })
  status: ReviewReportStatus;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
    comment: 'Ghi chu xu ly cua Admin',
  })
  resolvedNote?: string | null;
}
