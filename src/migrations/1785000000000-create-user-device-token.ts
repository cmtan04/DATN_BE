import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserDeviceToken1785000000000 implements MigrationInterface {
  name = 'CreateUserDeviceToken1785000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasTable = await queryRunner.hasTable('tb_user_device_token');

    if (hasTable) {
      return;
    }

    await queryRunner.query(`
      CREATE TABLE \`tb_user_device_token\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm tạo',
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT 'Thời điểm cập nhật',
        \`deletedAt\` timestamp(6) NULL COMMENT 'Thời điểm xóa mềm',
        \`userId\` int NOT NULL COMMENT 'User ID',
        \`token\` varchar(512) NOT NULL COMMENT 'FCM/APNs device token',
        \`platform\` varchar(32) NOT NULL COMMENT 'Device platform (ios, android, web)',
        UNIQUE INDEX \`UQ_USER_DEVICE_TOKEN_TOKEN\` (\`token\`),
        INDEX \`IDX_USER_DEVICE_TOKEN_USER\` (\`userId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasTable = await queryRunner.hasTable('tb_user_device_token');

    if (!hasTable) {
      return;
    }

    await queryRunner.query('DROP TABLE `tb_user_device_token`');
  }
}
