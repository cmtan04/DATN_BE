import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableIndex,
} from 'typeorm';

export class Uc06ReviewReportAndRepliedAt1797811200000 implements MigrationInterface {
  name = 'Uc06ReviewReportAndRepliedAt1797811200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasRepliedAt = await queryRunner.hasColumn(
      'tb_location_review',
      'repliedAt',
    );
    if (!hasRepliedAt) {
      await queryRunner.addColumn(
        'tb_location_review',
        new TableColumn({
          name: 'repliedAt',
          type: 'datetime',
          isNullable: true,
          comment: 'Thoi diem chu co so phan hoi',
        }),
      );
    }

    const hasReportTable = await queryRunner.hasTable('tb_review_report');
    if (!hasReportTable) {
      await queryRunner.createTable(
        new Table({
          name: 'tb_review_report',
          columns: [
            {
              name: 'id',
              type: 'int',
              isPrimary: true,
              isGenerated: true,
              generationStrategy: 'increment',
            },
            {
              name: 'reviewId',
              type: 'int',
              isNullable: false,
            },
            {
              name: 'reporterId',
              type: 'int',
              isNullable: false,
            },
            {
              name: 'reason',
              type: 'varchar',
              length: '500',
              isNullable: false,
            },
            {
              name: 'status',
              type: 'varchar',
              length: '32',
              isNullable: false,
              default: "'PENDING'",
            },
            {
              name: 'resolvedNote',
              type: 'varchar',
              length: '500',
              isNullable: true,
            },
            {
              name: 'createdAt',
              type: 'timestamp',
              default: 'CURRENT_TIMESTAMP',
            },
            {
              name: 'updatedAt',
              type: 'timestamp',
              default: 'CURRENT_TIMESTAMP',
              onUpdate: 'CURRENT_TIMESTAMP',
            },
            {
              name: 'deletedAt',
              type: 'timestamp',
              isNullable: true,
            },
          ],
        }),
        true,
      );

      await queryRunner.createIndex(
        'tb_review_report',
        new TableIndex({
          name: 'UQ_review_report_review_reporter',
          columnNames: ['reviewId', 'reporterId'],
          isUnique: true,
        }),
      );
      await queryRunner.createIndex(
        'tb_review_report',
        new TableIndex({
          name: 'idx_review_report_status',
          columnNames: ['status'],
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasReportTable = await queryRunner.hasTable('tb_review_report');
    if (hasReportTable) {
      await queryRunner.dropTable('tb_review_report', true);
    }

    const hasRepliedAt = await queryRunner.hasColumn(
      'tb_location_review',
      'repliedAt',
    );
    if (hasRepliedAt) {
      await queryRunner.dropColumn('tb_location_review', 'repliedAt');
    }
  }
}
