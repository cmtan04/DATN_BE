import { MigrationInterface, QueryRunner } from 'typeorm';

export class Uc01OtpAndOwnerApplication1786000000000 implements MigrationInterface {
  name = 'Uc01OtpAndOwnerApplication1786000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`tb_owner_application\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        \`deletedAt\` timestamp(6) NULL,
        \`userId\` int NOT NULL,
        \`businessName\` varchar(255) NOT NULL,
        \`businessAddress\` varchar(500) NOT NULL,
        \`identityDocUrl\` varchar(500) NULL,
        \`description\` text NULL,
        \`status\` varchar(20) NOT NULL DEFAULT 'PENDING',
        \`rejectReason\` text NULL,
        \`reviewedBy\` int NULL,
        \`reviewedAt\` timestamp NULL,
        INDEX \`IDX_OWNER_APP_USER_STATUS\` (\`userId\`, \`status\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    const hasPurpose = await queryRunner.hasColumn('otp', 'purpose');
    if (!hasPurpose) {
      await queryRunner.query(
        `ALTER TABLE \`otp\` ADD \`purpose\` varchar(10) NOT NULL DEFAULT 'RESET'`,
      );
    }

    const hasIsUsed = await queryRunner.hasColumn('otp', 'isUsed');
    if (!hasIsUsed) {
      await queryRunner.query(
        `ALTER TABLE \`otp\` ADD \`isUsed\` tinyint NOT NULL DEFAULT 0`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasIsUsed = await queryRunner.hasColumn('otp', 'isUsed');
    if (hasIsUsed) {
      await queryRunner.query(`ALTER TABLE \`otp\` DROP COLUMN \`isUsed\``);
    }

    const hasPurpose = await queryRunner.hasColumn('otp', 'purpose');
    if (hasPurpose) {
      await queryRunner.query(`ALTER TABLE \`otp\` DROP COLUMN \`purpose\``);
    }

    await queryRunner.query(`DROP TABLE IF EXISTS \`tb_owner_application\``);
  }
}
