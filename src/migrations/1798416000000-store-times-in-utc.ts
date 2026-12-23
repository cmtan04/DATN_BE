import { MigrationInterface, QueryRunner } from 'typeorm';

// Times the backend writes itself into `timestamp` columns. The database fills
// in the others, and those were always stored right.
const WRITTEN_BY_BACKEND = [
  ['tb_bank_transfer', 'createdAt', true],
  ['tb_owner_payout', 'createdAt', true],
  ['tb_refund_request', 'processedAt', true],
  ['tb_owner_application', 'reviewedAt', true],
  ['tb_token_blacklist', 'expiresAt', false],
] as const;

/**
 * Connections used the time zone of the server, so on a server in Vietnam the
 * UTC times of the backend were stored 7 hours early. They now use UTC.
 * Stop the backend first: rows written by the new version must not be moved.
 */
export class StoreTimesInUtc1798416000000 implements MigrationInterface {
  name = 'StoreTimesInUtc1798416000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.move(queryRunner, 1);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.move(queryRunner, -1);
  }

  /** Vietnam has no summer time, so one offset fits every row. */
  public serverOffsetMinutes = async (
    queryRunner: QueryRunner,
  ): Promise<number> => {
    const [{ minutes }] = (await queryRunner.query(
      "SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', @@global.time_zone)) AS minutes",
    )) as { minutes: string | number }[];
    return Number(minutes);
  };

  private async move(queryRunner: QueryRunner, sign: 1 | -1): Promise<void> {
    const offset = await this.serverOffsetMinutes(queryRunner);
    if (!offset) return;
    for (const [table, column, hasUpdatedAt] of WRITTEN_BY_BACKEND)
      await queryRunner.query(
        `UPDATE ${table} SET ${column} = DATE_ADD(${column}, INTERVAL ? MINUTE)${hasUpdatedAt ? ', updatedAt = updatedAt' : ''} WHERE ${column} IS NOT NULL`,
        [sign * offset],
      );
    // The hold ends 10 minutes after creation and is stored in UTC, so it tells
    // which bookings are off (older versions let the database fill this in).
    // Unpaid bookings from before Uc04BookingHoldAndPayment may look the same;
    // they ended long ago, and only their creation time shifts.
    await queryRunner.query(
      `UPDATE tb_booking SET createdAt = DATE_ADD(createdAt, INTERVAL ? MINUTE), updatedAt = updatedAt
       WHERE TIMESTAMPDIFF(MINUTE, CONVERT_TZ(createdAt, @@session.time_zone, '+00:00'), holdExpiresAt) = ?`,
      [sign * offset, sign === 1 ? offset + 10 : 10],
    );
  }
}
