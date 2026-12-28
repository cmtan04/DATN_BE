import { MigrationInterface, QueryRunner } from 'typeorm';

const table = 'tb_notification';
const calendarTitle = 'Lịch cơ sở đã thay đổi';

const clientTypes = [
  'BOOKING_CHECKED_IN',
  'BOOKING_COMPLETED',
  'BOOKING_NO_SHOW',
  'REFUND_DECIDED',
  'REFUND_BANK_INFO_REQUIRED',
  'QUESTION_ANSWERED',
  'REVIEW_REPLIED',
  'OWNER_APPLICATION_DECIDED',
];
const cmsTypes = [
  'QUESTION_CREATED',
  'REVIEW_CREATED',
  'REVIEW_REPORTED',
  'OWNER_PAYOUT',
  'BANK_ACCOUNT_CHANGED',
  'LOCATION_UNLOCK_REQUESTED',
  'LOCATION_UNLOCK_REJECTED',
  'OWNER_APPLICATION_SUBMITTED',
  'REFUND_REQUESTED',
  'TRANSFER_ALERT',
  'NO_SHOW_DISPUTED',
];

/** Guests and owners share the other types, so more than the type decides. */
const rules: [
  audience: 'client' | 'cms',
  condition: string,
  params?: unknown[],
][] = [
  ['client', 'n.type IN (?)', [clientTypes]],
  ['cms', 'n.type IN (?)', [cmsTypes]],
  [
    'cms',
    "n.type = 'GENERAL' AND (n.eventKey LIKE 'location-lock:%' OR n.eventKey LIKE 'payment:%:reconcile:%')",
  ],
  ['client', "n.type = 'GENERAL' AND n.eventKey LIKE 'refund:%'"],
  [
    'cms',
    "n.type = 'PAYMENT_SUCCEEDED' AND n.eventKey LIKE 'payment:%:succeeded:owner'",
  ],
  [
    'client',
    "n.type = 'PAYMENT_SUCCEEDED' AND n.eventKey LIKE 'payment:%:succeeded'",
  ],
  [
    'cms',
    "n.type IN ('BOOKING_CREATED', 'BOOKING_CANCELLED', 'HOLD_EXPIRED') AND n.title = ?",
    [calendarTitle],
  ],
  ['client', 'n.bookingCode IS NOT NULL'],
];

/**
 * Tells the app and web apart from the CMS. NULL is shown on both, which is
 * also what an old row keeps when nothing tells its side.
 */
export class NotificationAudience1798848000000 implements MigrationInterface {
  name = 'NotificationAudience1798848000000';

  // DDL commits at once, hence the check: it can be rerun.
  public async up(runner: QueryRunner): Promise<void> {
    if (!(await runner.hasColumn(table, 'audience')))
      await runner.query(
        `ALTER TABLE ${table} ADD COLUMN audience varchar(8) NULL`,
      );
    // updatedAt would move by itself.
    for (const [audience, condition, params = []] of rules)
      await runner.query(
        `UPDATE ${table} n SET n.audience = ?, n.updatedAt = n.updatedAt WHERE n.audience IS NULL AND ${condition}`,
        [audience, ...params],
      );
    // Owners cannot book their own place, so the guest is never the owner.
    await runner.query(
      `UPDATE ${table} n
       JOIN tb_booking b
         ON b.id = CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(n.eventKey, ':', 2), ':', -1) AS UNSIGNED)
       SET n.audience = IF(b.userId = n.userId, 'client', 'cms'), n.updatedAt = n.updatedAt
       WHERE n.audience IS NULL AND n.eventKey LIKE 'booking:%'`,
    );
  }

  /** Loses the side of each notification, not the notifications. */
  public async down(runner: QueryRunner): Promise<void> {
    if (await runner.hasColumn(table, 'audience'))
      await runner.query(`ALTER TABLE ${table} DROP COLUMN audience`);
  }
}
