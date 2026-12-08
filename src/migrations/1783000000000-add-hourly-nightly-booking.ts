import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHourlyNightlyBooking1783000000000
  implements MigrationInterface
{
  name = 'AddHourlyNightlyBooking1783000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const locationTable = await queryRunner.getTable('tb_location');
    if (locationTable) {
      if (!locationTable.columns.some((c) => c.name === 'hourlyPrice')) {
        await queryRunner.query(
          "ALTER TABLE `tb_location` ADD COLUMN `hourlyPrice` int NULL COMMENT 'Gia thue theo gio VND' AFTER `price`",
        );
      }
      if (!locationTable.columns.some((c) => c.name === 'nightlyPrice')) {
        await queryRunner.query(
          "ALTER TABLE `tb_location` ADD COLUMN `nightlyPrice` int NULL COMMENT 'Gia thue theo dem VND' AFTER `hourlyPrice`",
        );
      }
      if (!locationTable.columns.some((c) => c.name === 'minHours')) {
        await queryRunner.query(
          "ALTER TABLE `tb_location` ADD COLUMN `minHours` int NOT NULL DEFAULT 1 COMMENT 'So gio thue toi thieu' AFTER `nightlyPrice`",
        );
      }
      if (!locationTable.columns.some((c) => c.name === 'bufferMinutes')) {
        await queryRunner.query(
          "ALTER TABLE `tb_location` ADD COLUMN `bufferMinutes` int NOT NULL DEFAULT 0 COMMENT 'Thoi gian don phong dem (phut)' AFTER `minHours`",
        );
      }
    }

    const bookingTable = await queryRunner.getTable('tb_booking');
    if (bookingTable) {
      if (!bookingTable.columns.some((c) => c.name === 'bookingType')) {
        await queryRunner.query(
          "ALTER TABLE `tb_booking` ADD COLUMN `bookingType` enum('HOURLY','NIGHTLY') NOT NULL DEFAULT 'NIGHTLY' COMMENT 'Hinh thuc thue: HOURLY hoac NIGHTLY' AFTER `bookingCode`",
        );
      }
      if (!bookingTable.columns.some((c) => c.name === 'startTime')) {
        await queryRunner.query(
          "ALTER TABLE `tb_booking` ADD COLUMN `startTime` datetime NULL COMMENT 'Thoi diem bat dau chinh xac' AFTER `endDate`",
        );
      }
      if (!bookingTable.columns.some((c) => c.name === 'endTime')) {
        await queryRunner.query(
          "ALTER TABLE `tb_booking` ADD COLUMN `endTime` datetime NULL COMMENT 'Thoi diem ket thuc chinh xac' AFTER `startTime`",
        );
      }

      await queryRunner.query(
        "UPDATE `tb_booking` SET `startTime` = TIMESTAMP(`startDate`, '14:00:00'), `endTime` = TIMESTAMP(`endDate`, '12:00:00') WHERE `startTime` IS NULL OR `endTime` IS NULL",
      );

      if (
        !bookingTable.indices.some(
          (i) => i.name === 'idx_booking_location_status_time',
        )
      ) {
        await queryRunner.query(
          'CREATE INDEX `idx_booking_location_status_time` ON `tb_booking` (`locationId`, `status`, `startTime`, `endTime`)',
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const bookingTable = await queryRunner.getTable('tb_booking');
    if (bookingTable) {
      if (
        bookingTable.indices.some(
          (i) => i.name === 'idx_booking_location_status_time',
        )
      ) {
        await queryRunner.query(
          'DROP INDEX `idx_booking_location_status_time` ON `tb_booking`',
        );
      }
      if (bookingTable.columns.some((c) => c.name === 'endTime')) {
        await queryRunner.query(
          'ALTER TABLE `tb_booking` DROP COLUMN `endTime`',
        );
      }
      if (bookingTable.columns.some((c) => c.name === 'startTime')) {
        await queryRunner.query(
          'ALTER TABLE `tb_booking` DROP COLUMN `startTime`',
        );
      }
      if (bookingTable.columns.some((c) => c.name === 'bookingType')) {
        await queryRunner.query(
          'ALTER TABLE `tb_booking` DROP COLUMN `bookingType`',
        );
      }
    }

    const locationTable = await queryRunner.getTable('tb_location');
    if (locationTable) {
      if (locationTable.columns.some((c) => c.name === 'bufferMinutes')) {
        await queryRunner.query(
          'ALTER TABLE `tb_location` DROP COLUMN `bufferMinutes`',
        );
      }
      if (locationTable.columns.some((c) => c.name === 'minHours')) {
        await queryRunner.query(
          'ALTER TABLE `tb_location` DROP COLUMN `minHours`',
        );
      }
      if (locationTable.columns.some((c) => c.name === 'nightlyPrice')) {
        await queryRunner.query(
          'ALTER TABLE `tb_location` DROP COLUMN `nightlyPrice`',
        );
      }
      if (locationTable.columns.some((c) => c.name === 'hourlyPrice')) {
        await queryRunner.query(
          'ALTER TABLE `tb_location` DROP COLUMN `hourlyPrice`',
        );
      }
    }
  }
}
