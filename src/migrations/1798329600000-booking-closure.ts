import { MigrationInterface, QueryRunner } from 'typeorm';

const COLUMNS = {
  cancelledBy: 'int NULL',
  cancelReason: 'varchar(500) NULL',
  noShowState: 'varchar(16) NULL',
  noShowAt: 'datetime NULL',
  noShowBy: 'int NULL',
  arrivalNote: 'varchar(500) NULL',
  noShowDecidedBy: 'int NULL',
  noShowDecisionNote: 'varchar(500) NULL',
};

export class BookingClosure1798329600000 implements MigrationInterface {
  name = 'BookingClosure1798329600000';

  // Columns may already exist where TYPEORM_SYNC was on, hence the check.
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, type] of Object.entries(COLUMNS))
      if (!(await queryRunner.hasColumn('tb_booking', name)))
        await queryRunner.query(
          `ALTER TABLE \`tb_booking\` ADD \`${name}\` ${type}`,
        );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The previous version does not know this status.
    const [{ total }] = (await queryRunner.query(
      'SELECT COUNT(*) AS total FROM tb_booking WHERE status = 6',
    )) as { total: string }[];
    if (Number(total) > 0)
      throw new Error(`Cannot revert: ${total} bookings are marked NO_SHOW.`);
    for (const name of Object.keys(COLUMNS))
      await queryRunner.query(
        `ALTER TABLE \`tb_booking\` DROP COLUMN \`${name}\``,
      );
  }
}
