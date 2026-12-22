import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueUserEmail1798070400000 implements MigrationInterface {
  name = 'UniqueUserEmail1798070400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Merging accounts is a human decision: stop and name them, change nothing.
    const duplicates = (await queryRunner.query(
      'SELECT GROUP_CONCAT(id ORDER BY id) AS ids FROM tb_user_default GROUP BY email HAVING COUNT(*) > 1',
    )) as { ids: string }[];
    if (duplicates.length > 0) {
      throw new Error(
        'Cannot make tb_user_default.email unique. These user ids share an email: ' +
          duplicates.map(({ ids }) => `[${ids}]`).join(' '),
      );
    }
    // Indexes may already exist where TYPEORM_SYNC was on, hence the checks.
    if (!(await this.hasIndex(queryRunner, 'tb_user_default', 'UQ_USER_EMAIL')))
      await queryRunner.query(
        'CREATE UNIQUE INDEX UQ_USER_EMAIL ON tb_user_default (email)',
      );
    if (
      !(await this.hasIndex(
        queryRunner,
        'tb_location_media',
        'IDX_LOCATION_MEDIA_LOCATION_ORDER',
      ))
    )
      await queryRunner.query(
        'CREATE INDEX IDX_LOCATION_MEDIA_LOCATION_ORDER ON tb_location_media (locationId, displayOrder)',
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IDX_LOCATION_MEDIA_LOCATION_ORDER ON tb_location_media',
    );
    await queryRunner.query('DROP INDEX UQ_USER_EMAIL ON tb_user_default');
  }

  private async hasIndex(
    queryRunner: QueryRunner,
    table: string,
    index: string,
  ): Promise<boolean> {
    const rows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1',
      [table, index],
    )) as unknown[];
    return rows.length > 0;
  }
}
