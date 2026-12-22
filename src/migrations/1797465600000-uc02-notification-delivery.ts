import { MigrationInterface, QueryRunner, Table, TableColumn } from 'typeorm';

const notification = 'tb_notification';
const token = 'tb_user_device_token';
const eventIndex = 'UQ_NOTIFICATION_USER_EVENT';
const tokenIndex = 'UQ_USER_DEVICE_TOKEN_TOKEN';
const legacyCollation = 'utf8mb4_unicode_ci';
const exactCollation = 'utf8mb4_0900_bin';

interface SchemaState {
  columns: Set<string>;
  eventIndex: boolean;
  tokenIndex: boolean;
  collation: string;
}

export class Uc02NotificationDelivery1797465600000 implements MigrationInterface {
  name = 'Uc02NotificationDelivery1797465600000';

  // DDL commits statement by statement, and TiDB refuses to combine these
  // changes. Every step checks what is there, so an interrupted run can be rerun.
  public async up(runner: QueryRunner): Promise<void> {
    const state = await this.inspect(runner);
    const add = async (table: string, name: string, definition: string) => {
      if (!state.columns.has(name))
        await runner.query(
          `ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`,
        );
    };
    await add(notification, 'type', "varchar(50) NOT NULL DEFAULT 'GENERAL'");
    await add(notification, 'eventKey', 'varchar(128) NULL');
    if (!state.eventIndex)
      await runner.query(
        `ALTER TABLE ${notification} ADD UNIQUE INDEX ${eventIndex} (userId, eventKey)`,
      );
    await add(token, 'provider', "varchar(16) NOT NULL DEFAULT 'legacy'");
    await add(token, 'registrationVersion', 'int unsigned NOT NULL DEFAULT 1');
    await this.setTokenCollation(runner, state, exactCollation);
  }

  public async down(runner: QueryRunner): Promise<void> {
    const state = await this.inspect(runner);
    const drop = async (table: string, name: string) => {
      if (state.columns.has(name))
        await runner.query(`ALTER TABLE ${table} DROP COLUMN ${name}`);
    };
    if (state.collation !== legacyCollation) {
      const collisions: unknown = await runner.query(
        'SELECT 1 AS duplicate FROM tb_user_device_token ' +
          'GROUP BY token COLLATE utf8mb4_unicode_ci HAVING COUNT(*) > 1 LIMIT 1',
      );
      if (!Array.isArray(collisions) || collisions.length > 0) {
        throw new Error(
          'Cannot restore legacy device token collation: conflicting tokens exist',
        );
      }
    }
    await this.setTokenCollation(runner, state, legacyCollation);
    await drop(token, 'provider');
    await drop(token, 'registrationVersion');
    if (state.eventIndex)
      await runner.query(
        `ALTER TABLE ${notification} DROP INDEX ${eventIndex}`,
      );
    await drop(notification, 'eventKey');
    await drop(notification, 'type');
  }

  // TiDB cannot change the collation of a column while an index covers it.
  private async setTokenCollation(
    runner: QueryRunner,
    state: SchemaState,
    collation: string,
  ): Promise<void> {
    const changes = state.collation !== collation;
    if (changes) {
      if (state.tokenIndex)
        await runner.query(`ALTER TABLE ${token} DROP INDEX ${tokenIndex}`);
      await runner.query(
        `ALTER TABLE ${token} MODIFY COLUMN token varchar(512) ` +
          `CHARACTER SET utf8mb4 COLLATE ${collation} NOT NULL ` +
          "COMMENT 'FCM/APNs device token'",
      );
    }
    if (changes || !state.tokenIndex)
      await runner.query(
        `ALTER TABLE ${token} ADD UNIQUE INDEX ${tokenIndex} (token)`,
      );
  }

  /** Accepts the old schema, the new one, and any step between the two. */
  private async inspect(runner: QueryRunner): Promise<SchemaState> {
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
    const collation = tokenColumns[0]?.collationName;
    const hasEventIndex = history.indices.some(
      ({ name }) => name === eventIndex,
    );
    const hasTokenIndex = devices.indices.some(
      ({ name }) => name === tokenIndex,
    );
    const defaultOf = (column: TableColumn) =>
      String(column.default).replace(/^'|'$/g, '');
    const valid =
      (!kind ||
        (kind.type === 'varchar' &&
          kind.length === '50' &&
          !kind.isNullable &&
          defaultOf(kind) === 'GENERAL')) &&
      (!eventKey ||
        (eventKey.type === 'varchar' &&
          eventKey.length === '128' &&
          eventKey.isNullable)) &&
      (!hasEventIndex ||
        this.hasUniqueIndex(history, eventIndex, ['userId', 'eventKey'])) &&
      deviceToken?.type === 'varchar' &&
      deviceToken.length === '512' &&
      !deviceToken.isNullable &&
      [legacyCollation, exactCollation].includes(collation) &&
      (!hasTokenIndex || this.hasUniqueIndex(devices, tokenIndex, ['token'])) &&
      (!provider ||
        (provider.type === 'varchar' &&
          provider.length === '16' &&
          !provider.isNullable &&
          defaultOf(provider) === 'legacy')) &&
      (!version ||
        (version.type === 'int' &&
          version.unsigned &&
          !version.isNullable &&
          defaultOf(version) === '1'));
    if (!valid) {
      throw new Error(
        'UC-02 found an unexpected notification schema; inspect before retrying',
      );
    }
    return {
      columns: new Set(
        [kind, eventKey, provider, version].flatMap((column) =>
          column ? [column.name] : [],
        ),
      ),
      eventIndex: hasEventIndex,
      tokenIndex: hasTokenIndex,
      collation,
    };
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
