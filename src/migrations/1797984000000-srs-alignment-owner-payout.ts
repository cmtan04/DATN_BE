import { MigrationInterface, QueryRunner } from 'typeorm';

const BASE_COLUMNS = `
  \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
  \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  \`deletedAt\` timestamp(6) NULL,
`;

export class SrsAlignmentOwnerPayout1797984000000 implements MigrationInterface {
  name = 'SrsAlignmentOwnerPayout1797984000000';

  // Objects may already exist where TYPEORM_SYNC was on, hence the checks.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`tb_owner_bank_account\` (
      ${BASE_COLUMNS}
      \`ownerId\` int NOT NULL,
      \`bankBin\` varchar(6) NOT NULL,
      \`accountNumber\` varchar(19) NOT NULL,
      \`accountHolder\` varchar(100) NOT NULL,
      \`changedAt\` datetime NOT NULL,
      UNIQUE INDEX \`UQ_OWNER_BANK_ACCOUNT_OWNER\` (\`ownerId\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`tb_owner_payout\` (
      ${BASE_COLUMNS}
      \`bookingId\` int NOT NULL,
      \`ownerId\` int NOT NULL,
      \`amount\` int NOT NULL,
      \`status\` varchar(20) NOT NULL DEFAULT 'PENDING',
      \`claimVersion\` int NOT NULL DEFAULT 0,
      \`claimedBy\` int NULL,
      \`claimedAt\` datetime NULL,
      \`bankBin\` varchar(6) NULL,
      \`accountNumber\` varchar(19) NULL,
      \`accountHolder\` varchar(100) NULL,
      \`transferReference\` varchar(100) NULL,
      \`paidBy\` int NULL,
      \`paidAt\` datetime NULL,
      \`history\` json NOT NULL,
      UNIQUE INDEX \`UQ_OWNER_PAYOUT_BOOKING\` (\`bookingId\`),
      UNIQUE INDEX \`UQ_OWNER_PAYOUT_REFERENCE\` (\`transferReference\`),
      INDEX \`IDX_OWNER_PAYOUT_OWNER_STATUS\` (\`ownerId\`, \`status\`),
      INDEX \`IDX_OWNER_PAYOUT_STATUS_CREATED\` (\`status\`, \`createdAt\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
    if (!(await queryRunner.hasColumn('tb_booking', 'cancelledAt'))) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` ADD `cancelledAt` datetime NULL',
      );
    }
    // Rejected refunds used to leave the payment at REFUND_PENDING (5).
    await queryRunner.query(`UPDATE tb_payment p SET p.status = 1
      WHERE p.status = 5 AND 'REJECTED' = (
        SELECT r.status FROM tb_refund_request r
        WHERE r.paymentId = p.id AND r.deletedAt IS NULL
        ORDER BY r.id DESC LIMIT 1
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasColumn('tb_booking', 'cancelledAt')) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` DROP COLUMN `cancelledAt`',
      );
    }
    await queryRunner.query('DROP TABLE IF EXISTS `tb_owner_payout`');
    await queryRunner.query('DROP TABLE IF EXISTS `tb_owner_bank_account`');
  }
}
