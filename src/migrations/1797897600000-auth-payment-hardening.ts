import { MigrationInterface, QueryRunner } from 'typeorm';

const COLUMNS: [table: string, column: string, definition: string][] = [
  ['otp', 'attempts', 'int NOT NULL DEFAULT 0'],
  ['tb_user_default', 'tokenVersion', 'int NOT NULL DEFAULT 0'],
  ['tb_payos_webhook_event', 'paymentId', 'int NULL'],
  ['tb_payos_webhook_event', 'amount', 'int NULL'],
  ['tb_refund_request', 'adminNote', 'varchar(500) NULL'],
  ['tb_refund_request', 'processedBy', 'int NULL'],
  ['tb_refund_request', 'processedAt', 'timestamp NULL'],
];

export class AuthPaymentHardening1797897600000 implements MigrationInterface {
  name = 'AuthPaymentHardening1797897600000';

  // Columns may already exist where TYPEORM_SYNC was on, hence the checks.
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column, definition] of COLUMNS) {
      if (await queryRunner.hasColumn(table, column)) continue;
      await queryRunner.query(
        `ALTER TABLE \`${table}\` ADD \`${column}\` ${definition}`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of [...COLUMNS].reverse()) {
      if (!(await queryRunner.hasColumn(table, column))) continue;
      await queryRunner.query(
        `ALTER TABLE \`${table}\` DROP COLUMN \`${column}\``,
      );
    }
  }
}
