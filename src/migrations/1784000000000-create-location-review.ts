import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLocationReview1784000000000 implements MigrationInterface {
  name = 'CreateLocationReview1784000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasTable = await queryRunner.hasTable('tb_location_review');
    if (!hasTable) {
      await queryRunner.query(`
        CREATE TABLE \`tb_location_review\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
          \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
          \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
          \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
          \`userId\` int NOT NULL COMMENT 'ID nguoi danh gia',
          \`locationId\` int NOT NULL COMMENT 'ID dia diem',
          \`bookingId\` int NOT NULL COMMENT 'ID don dat cho',
          \`rating\` int NOT NULL COMMENT 'Diem danh gia (1-5)',
          \`comment\` text NULL COMMENT 'Noi dung nhan xet cua khach',
          \`ownerReply\` text NULL COMMENT 'Phan hoi cua chu co so',
          \`isHidden\` tinyint NOT NULL DEFAULT 0 COMMENT 'Trang thai an danh gia boi Admin',
          UNIQUE INDEX \`UQ_location_review_booking\` (\`bookingId\`),
          INDEX \`idx_location_review_location_hidden\` (\`locationId\`, \`isHidden\`),
          INDEX \`idx_location_review_user\` (\`userId\`),
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasTable = await queryRunner.hasTable('tb_location_review');
    if (hasTable) {
      await queryRunner.query('DROP TABLE `tb_location_review`');
    }
  }
}
