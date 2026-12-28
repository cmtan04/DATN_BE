import { MigrationInterface, QueryRunner } from 'typeorm';

const table = 'tb_location';
const columns = {
  lockReason: 'varchar(500) NULL',
  lockedAt: 'timestamp(6) NULL',
};

export class LocationUnlockRequest1798761600000 implements MigrationInterface {
  name = 'LocationUnlockRequest1798761600000';

  // DDL commits statement by statement, hence the checks: it can be rerun.
  public async up(runner: QueryRunner): Promise<void> {
    for (const [name, definition] of Object.entries(columns))
      if (!(await runner.hasColumn(table, name)))
        await runner.query(
          `ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`,
        );
    await runner.query(`CREATE TABLE IF NOT EXISTS \`tb_location_unlock_request\` (
      \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
      \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      \`deletedAt\` timestamp(6) NULL,
      \`locationId\` int NOT NULL,
      \`ownerId\` int NOT NULL,
      \`message\` varchar(1000) NOT NULL,
      \`status\` varchar(20) NOT NULL DEFAULT 'PENDING',
      \`rejectReason\` varchar(500) NULL,
      \`decidedBy\` int NULL,
      \`decidedAt\` timestamp(6) NULL,
      INDEX \`idx_location_unlock_request_location\` (\`locationId\`, \`status\`),
      INDEX \`idx_location_unlock_request_status\` (\`status\`, \`createdAt\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
  }

  /** Loses the lock reasons and the requests; locations stay locked. */
  public async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE IF EXISTS `tb_location_unlock_request`');
    for (const name of Object.keys(columns))
      if (await runner.hasColumn(table, name))
        await runner.query(`ALTER TABLE ${table} DROP COLUMN ${name}`);
  }
}
