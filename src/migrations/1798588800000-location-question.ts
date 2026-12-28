import { MigrationInterface, QueryRunner } from 'typeorm';

export class LocationQuestion1798588800000 implements MigrationInterface {
  name = 'LocationQuestion1798588800000';

  // The table may already exist where TYPEORM_SYNC was on, hence the check.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`tb_location_question\` (
      \`id\` int NOT NULL AUTO_INCREMENT COMMENT 'Primary key',
      \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      \`deletedAt\` timestamp(6) NULL,
      \`locationId\` int NOT NULL,
      \`userId\` int NOT NULL,
      \`content\` varchar(500) NOT NULL,
      \`answer\` varchar(1000) NULL,
      \`answeredAt\` datetime NULL,
      \`isHidden\` tinyint NOT NULL DEFAULT 0,
      INDEX \`idx_location_question_location\` (\`locationId\`, \`isHidden\`, \`answeredAt\`),
      INDEX \`idx_location_question_user\` (\`userId\`, \`locationId\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
  }

  /** Loses every question and answer. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `tb_location_question`');
  }
}
