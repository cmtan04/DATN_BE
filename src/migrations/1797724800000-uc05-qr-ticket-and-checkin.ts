import { MigrationInterface, QueryRunner } from 'typeorm';

export class Uc05QrTicketAndCheckin1797724800000 implements MigrationInterface {
  name = 'Uc05QrTicketAndCheckin1797724800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasQr = await queryRunner.hasColumn('tb_booking', 'qrTicketToken');
    if (!hasQr) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` ADD `qrTicketToken` varchar(512) NULL',
      );
    }
    const hasCheckedIn = await queryRunner.hasColumn(
      'tb_booking',
      'checkedInAt',
    );
    if (!hasCheckedIn) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` ADD `checkedInAt` datetime NULL',
      );
    }
    const hasCheckedOut = await queryRunner.hasColumn(
      'tb_booking',
      'checkedOutAt',
    );
    if (!hasCheckedOut) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` ADD `checkedOutAt` datetime NULL',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasCheckedOut = await queryRunner.hasColumn(
      'tb_booking',
      'checkedOutAt',
    );
    if (hasCheckedOut) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` DROP COLUMN `checkedOutAt`',
      );
    }
    const hasCheckedIn = await queryRunner.hasColumn(
      'tb_booking',
      'checkedInAt',
    );
    if (hasCheckedIn) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` DROP COLUMN `checkedInAt`',
      );
    }
    const hasQr = await queryRunner.hasColumn('tb_booking', 'qrTicketToken');
    if (hasQr) {
      await queryRunner.query(
        'ALTER TABLE `tb_booking` DROP COLUMN `qrTicketToken`',
      );
    }
  }
}
