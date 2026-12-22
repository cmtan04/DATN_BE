import { MigrationInterface, QueryRunner } from 'typeorm';

const LOCATION_TABLE = 'tb_location';
const LOCKED_COLUMN = 'isLocked';

export class AddLocationIsLocked1797552000000 implements MigrationInterface {
  name = 'AddLocationIsLocked1797552000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable(LOCATION_TABLE);
    if (!table) {
      throw new Error('UC-03 requires tb_location table to exist');
    }

    if (!table.findColumnByName(LOCKED_COLUMN)) {
      await queryRunner.query(
        'ALTER TABLE tb_location ADD COLUMN isLocked tinyint(1) NOT NULL DEFAULT 0',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable(LOCATION_TABLE);
    if (!table) {
      return;
    }

    if (table.findColumnByName(LOCKED_COLUMN)) {
      await queryRunner.query('ALTER TABLE tb_location DROP COLUMN isLocked');
    }
  }
}
