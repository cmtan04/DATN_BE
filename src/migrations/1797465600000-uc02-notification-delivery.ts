import { MigrationInterface, QueryRunner, Table } from 'typeorm';

const notification = 'tb_notification';
const token = 'tb_user_device_token';
const eventIndex = 'UQ_NOTIFICATION_USER_EVENT';
const tokenIndex = 'UQ_USER_DEVICE_TOKEN_TOKEN';
const legacyCollation = 'utf8mb4_unicode_ci';
const exactCollation = 'utf8mb4_0900_bin';

export class Uc02NotificationDelivery1797465600000 implements MigrationInterface {
  name = 'Uc02NotificationDelivery1797465600000';

  public async up(runner: QueryRunner): Promise<void> {
    const [notificationReady, tokenReady] = await this.inspect(runner);

    if (!notificationReady) {
      await runner.query(
        'ALTER TABLE tb_notification ' +
          "ADD COLUMN type varchar(50) NOT NULL DEFAULT 'GENERAL', " +
          'ADD COLUMN eventKey varchar(128) NULL',
      );
      await runner.query(
        'ALTER TABLE tb_notification ' +
          'ADD UNIQUE INDEX UQ_NOTIFICATION_USER_EVENT (userId, eventKey)',
      );
    }

    if (!tokenReady) {
      await runner.query(
        'ALTER TABLE tb_user_device_token ' +
          "ADD COLUMN provider varchar(16) NOT NULL DEFAULT 'legacy', " +
          'ADD COLUMN registrationVersion int unsigned NOT NULL DEFAULT 1, ' +
          'MODIFY COLUMN token varchar(512) CHARACTER SET utf8mb4 ' +
          "COLLATE utf8mb4_0900_bin NOT NULL COMMENT 'FCM/APNs device token'",
      );
    }
  }

  public async down(runner: QueryRunner): Promise<void> {
    const [notificationReady, tokenReady] = await this.inspect(runner);
    if (tokenReady) {
      const collisions: unknown = await runner.query(
        'SELECT 1 AS duplicate FROM tb_user_device_token ' +
          'GROUP BY token COLLATE utf8mb4_unicode_ci HAVING COUNT(*) > 1 LIMIT 1',
      );
      if (!Array.isArray(collisions) || collisions.length > 0) {
        throw new Error(
          'Cannot restore legacy device token collation: conflicting tokens exist',
        );
      }
      await runner.query(
        'ALTER TABLE tb_user_device_token ' +
          'MODIFY COLUMN token varchar(512) CHARACTER SET utf8mb4 ' +
          "COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'FCM/APNs device token', " +
          'DROP COLUMN provider, DROP COLUMN registrationVersion',
      );
    }

    if (notificationReady) {
      await runner.query(
        'ALTER TABLE tb_notification DROP INDEX UQ_NOTIFICATION_USER_EVENT',
      );
      await runner.query(
        'ALTER TABLE tb_notification DROP COLUMN eventKey, DROP COLUMN type',
      );
    }
  }

  private async inspect(runner: QueryRunner): Promise<[boolean, boolean]> {
    const history = await runner.getTable(notification);
    const devices = await runner.getTable(token);
    if (!history || !devices) {
      throw new Error(
        'UC-02 requires the notification and device token tables',
      );
    }

    const kind = history.findColumnByName('type');
    const eventKey = history.findColumnByName('eventKey');
    const provider = devices.findColumnByName('provider');
    const version = devices.findColumnByName('registrationVersion');
    const deviceToken = devices.findColumnByName('token');
    const tokenColumns = (await runner.query(
      'SELECT COLLATION_NAME AS collationName FROM information_schema.COLUMNS ' +
        'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [token, 'token'],
    )) as Array<{ collationName: string }>;
    const tokenCollation = tokenColumns[0]?.collationName;
    const eventKeyIndex = history.indices.find(
      (index) => index.name === eventIndex,
    );
    const hasTokenKey = this.hasUniqueIndex(devices, tokenIndex, ['token']);
    const hasValidToken =
      deviceToken?.type === 'varchar' &&
      deviceToken.length === '512' &&
      !deviceToken.isNullable &&
      hasTokenKey;
    const notificationLegacy = !kind && !eventKey && !eventKeyIndex;
    const notificationReady =
      kind?.type === 'varchar' &&
      kind.length === '50' &&
      !kind.isNullable &&
      String(kind.default).replace(/^'|'$/g, '') === 'GENERAL' &&
      eventKey?.type === 'varchar' &&
      eventKey.length === '128' &&
      eventKey.isNullable &&
      this.hasUniqueIndex(history, eventIndex, ['userId', 'eventKey']);
    const tokenLegacy =
      hasValidToken &&
      tokenCollation === legacyCollation &&
      !provider &&
      !version;
    const tokenReady =
      hasValidToken &&
      tokenCollation === exactCollation &&
      provider?.type === 'varchar' &&
      provider.length === '16' &&
      !provider.isNullable &&
      String(provider.default).replace(/^'|'$/g, '') === 'legacy' &&
      version?.type === 'int' &&
      version.unsigned &&
      !version.isNullable &&
      String(version.default).replace(/^'|'$/g, '') === '1';
    if (
      (!notificationLegacy && !notificationReady) ||
      (!tokenLegacy && !tokenReady)
    ) {
      throw new Error(
        'UC-02 found an unexpected notification schema; inspect before retrying',
      );
    }
    return [notificationReady, tokenReady];
  }

  private hasUniqueIndex(
    table: Table,
    name: string,
    columns: string[],
  ): boolean {
    return table.indices.some(
      (index) =>
        index.name === name &&
        index.isUnique &&
        index.columnNames.join(',') === columns.join(','),
    );
  }
}
