import { MigrationInterface, QueryRunner } from 'typeorm';

const table = 'tb_notification';
const columns = {
  bookingCode: 'varchar(32) NULL',
  locationId: 'int NULL',
};

export class NotificationTarget1798675200000 implements MigrationInterface {
  name = 'NotificationTarget1798675200000';

  // DDL commits statement by statement, hence the checks: it can be rerun.
  public async up(runner: QueryRunner): Promise<void> {
    for (const [name, definition] of Object.entries(columns))
      if (!(await runner.hasColumn(table, name)))
        await runner.query(
          `ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`,
        );
  }

  /** Loses where each notification leads, not the notifications. */
  public async down(runner: QueryRunner): Promise<void> {
    for (const name of Object.keys(columns))
      if (await runner.hasColumn(table, name))
        await runner.query(`ALTER TABLE ${table} DROP COLUMN ${name}`);
  }
}
