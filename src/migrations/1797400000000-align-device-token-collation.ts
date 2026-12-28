import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLE = 'tb_user_device_token';
const TOKEN_INDEX = 'UQ_USER_DEVICE_TOKEN_TOKEN';
const DRIFTED_COLLATION = 'utf8mb4_bin';
const LEGACY_COLLATION = 'utf8mb4_unicode_ci';
const TARGET_COLLATION = 'utf8mb4_0900_bin';

export class AlignDeviceTokenCollation1797400000000 implements MigrationInterface {
  name = 'AlignDeviceTokenCollation1797400000000';

  // Runs before Uc02NotificationDelivery1797465600000 so TiDB/synced schemas using utf8mb4_bin pass UC-02 inspect().
  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable(TABLE))) {
      return;
    }

    const rows = (await queryRunner.query(
      'SELECT COLLATION_NAME AS collationName FROM information_schema.COLUMNS ' +
        'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [TABLE, 'token'],
    )) as Array<{ collationName: string }>;

    if (rows[0]?.collationName !== DRIFTED_COLLATION) {
      return;
    }

    const hasProvider = await queryRunner.hasColumn(TABLE, 'provider');
    const hasVersion = await queryRunner.hasColumn(
      TABLE,
      'registrationVersion',
    );
    if (hasProvider !== hasVersion) {
      throw new Error(
        'Unexpected partial tb_user_device_token schema; inspect before retrying',
      );
    }

    const nextCollation = hasProvider ? TARGET_COLLATION : LEGACY_COLLATION;
    const collisions = (await queryRunner.query(
      `SELECT 1 AS duplicate FROM ${TABLE} ` +
        `GROUP BY token COLLATE ${nextCollation} HAVING COUNT(*) > 1 LIMIT 1`,
    )) as unknown[];
    if (collisions.length > 0) {
      throw new Error(
        `Cannot align ${TABLE}.token to ${nextCollation}: conflicting tokens exist`,
      );
    }

    // TiDB rejects changing column collation while an index exists on that column.
    const indexRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.STATISTICS ' +
        'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1',
      [TABLE, TOKEN_INDEX],
    )) as unknown[];
    if (indexRows.length > 0) {
      await queryRunner.query(`ALTER TABLE ${TABLE} DROP INDEX ${TOKEN_INDEX}`);
    }

    await queryRunner.query(
      `ALTER TABLE ${TABLE} MODIFY COLUMN token varchar(512) ` +
        `CHARACTER SET utf8mb4 COLLATE ${nextCollation} NOT NULL ` +
        "COMMENT 'FCM/APNs device token'",
    );

    if (indexRows.length > 0) {
      await queryRunner.query(
        `ALTER TABLE ${TABLE} ADD UNIQUE INDEX ${TOKEN_INDEX} (token)`,
      );
    }
  }

  public async down(): Promise<void> {
    // No-op: repair migration for pre-existing utf8mb4_bin drift; canonical rollback is handled by UC-02.
  }
}
