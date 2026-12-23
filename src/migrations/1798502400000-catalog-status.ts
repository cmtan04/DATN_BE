import { MigrationInterface, QueryRunner } from 'typeorm';

const COLUMNS = [
  ['tb_service', 'isActive', 'tinyint NOT NULL DEFAULT 1'],
  ['tb_service', 'icon', 'varchar(30) NULL'],
  ['tb_location_type', 'isActive', 'tinyint NOT NULL DEFAULT 1'],
];

export class CatalogStatus1798502400000 implements MigrationInterface {
  name = 'CatalogStatus1798502400000';

  // Columns may already exist where TYPEORM_SYNC was on, hence the check.
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, name, type] of COLUMNS)
      if (!(await queryRunner.hasColumn(table, name)))
        await queryRunner.query(
          `ALTER TABLE \`${table}\` ADD \`${name}\` ${type}`,
        );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, name] of COLUMNS)
      await queryRunner.query(
        `ALTER TABLE \`${table}\` DROP COLUMN \`${name}\``,
      );
  }
}
