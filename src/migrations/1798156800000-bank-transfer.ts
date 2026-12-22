import { MigrationInterface, QueryRunner } from 'typeorm';

const REFUND_COLUMNS = {
  bankBin: 'varchar(6) NULL',
  transferReference: 'varchar(100) NULL',
  manualBy: 'int NULL',
  needsReview: 'tinyint(1) NOT NULL DEFAULT 0',
};

export class BankTransfer1798156800000 implements MigrationInterface {
  name = 'BankTransfer1798156800000';

  // Objects may already exist where TYPEORM_SYNC was on, hence the checks.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`tb_bank_transfer\` (
      \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
      \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      \`deletedAt\` timestamp(6) NULL,
      \`kind\` varchar(20) NOT NULL,
      \`sourceId\` int NOT NULL,
      \`attempt\` int NOT NULL,
      \`lockKey\` varchar(40) NULL,
      \`referenceId\` varchar(40) NOT NULL,
      \`idempotencyKey\` varchar(36) NOT NULL,
      \`amount\` int NOT NULL,
      \`bankBin\` varchar(6) NOT NULL,
      \`accountNumber\` varchar(19) NOT NULL,
      \`accountHolder\` varchar(100) NOT NULL,
      \`status\` varchar(20) NOT NULL DEFAULT 'QUEUED',
      \`sendCount\` int NOT NULL DEFAULT 0,
      \`sentAt\` datetime NULL,
      \`channel\` varchar(12) NULL,
      \`gatewayId\` varchar(100) NULL,
      \`bankReference\` varchar(100) NULL,
      \`recipientName\` varchar(100) NULL,
      \`errorMessage\` varchar(500) NULL,
      \`approvedBy\` int NOT NULL,
      \`lastCheckedAt\` datetime NULL,
      \`alertedAt\` datetime NULL,
      \`resolvedBy\` int NULL,
      \`resolveNote\` varchar(500) NULL,
      \`completedAt\` datetime NULL,
      UNIQUE INDEX \`UQ_BANK_TRANSFER_LOCK\` (\`lockKey\`),
      UNIQUE INDEX \`UQ_BANK_TRANSFER_REFERENCE\` (\`referenceId\`),
      UNIQUE INDEX \`UQ_BANK_TRANSFER_GATEWAY\` (\`gatewayId\`),
      INDEX \`IDX_BANK_TRANSFER_SOURCE\` (\`kind\`, \`sourceId\`),
      INDEX \`IDX_BANK_TRANSFER_STATUS\` (\`status\`, \`lastCheckedAt\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
    for (const [name, type] of Object.entries(REFUND_COLUMNS))
      if (!(await queryRunner.hasColumn('tb_refund_request', name)))
        await queryRunner.query(
          `ALTER TABLE \`tb_refund_request\` ADD \`${name}\` ${type}`,
        );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Dropping the table would lose track of money that is on its way.
    const [{ running }] = (await queryRunner.query(`SELECT
      (SELECT COUNT(*) FROM tb_bank_transfer WHERE status IN ('QUEUED','SENDING','SENT')) +
      (SELECT COUNT(*) FROM tb_refund_request WHERE status IN ('MANUAL','PROCESSING')) AS running`)) as {
      running: string;
    }[];
    if (Number(running) > 0)
      throw new Error(
        `Cannot revert: ${running} transfers are still running. Finish them first.`,
      );
    await queryRunner.query(
      "UPDATE tb_refund_request SET status = 'PENDING' WHERE status IN ('NEEDS_BANK_INFO','FAILED')",
    );
    await queryRunner.query(
      "UPDATE tb_owner_payout SET status = 'PENDING' WHERE status = 'FAILED'",
    );
    for (const name of Object.keys(REFUND_COLUMNS))
      await queryRunner.query(
        `ALTER TABLE \`tb_refund_request\` DROP COLUMN \`${name}\``,
      );
    await queryRunner.query('DROP TABLE `tb_bank_transfer`');
  }
}
