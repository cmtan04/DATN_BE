import { MigrationInterface, QueryRunner } from 'typeorm';

export class Uc04BookingHoldAndPayment1797638400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE tb_booking ADD holdExpiresAt datetime NULL, ADD quotedDepositAmount int NULL',
    );
    await queryRunner.query(
      'UPDATE tb_booking SET holdExpiresAt = DATE_ADD(createdAt, INTERVAL 10 MINUTE) WHERE status IN (0, 1)',
    );
    await queryRunner.query(
      'CREATE INDEX idx_booking_status_hold_expires ON tb_booking (status, holdExpiresAt)',
    );
    await queryRunner.query(
      'ALTER TABLE tb_payment ADD paidAt datetime NULL, ADD checkoutDetails json NULL, ADD checkoutClaimId varchar(36) NULL, ADD linkClosedAt datetime NULL',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE tb_payment DROP COLUMN linkClosedAt, DROP COLUMN checkoutClaimId, DROP COLUMN checkoutDetails, DROP COLUMN paidAt',
    );
    await queryRunner.query(
      'DROP INDEX idx_booking_status_hold_expires ON tb_booking',
    );
    await queryRunner.query(
      'ALTER TABLE tb_booking DROP COLUMN quotedDepositAmount, DROP COLUMN holdExpiresAt',
    );
  }
}
