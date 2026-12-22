import { MigrationInterface, QueryRunner } from 'typeorm';

/** Sign-in now looks emails up in lower case; TiDB compares them exactly. */
export class LowercaseUserEmail1798243200000 implements MigrationInterface {
  name = 'LowercaseUserEmail1798243200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Merging accounts is a human decision: stop and name them, change nothing.
    const duplicates = (await queryRunner.query(
      'SELECT GROUP_CONCAT(id ORDER BY id) AS ids FROM tb_user_default GROUP BY LOWER(email) HAVING COUNT(*) > 1',
    )) as { ids: string }[];
    if (duplicates.length > 0) {
      throw new Error(
        'Cannot lowercase tb_user_default.email. These user ids differ only in letter case: ' +
          duplicates.map(({ ids }) => `[${ids}]`).join(' '),
      );
    }
    await queryRunner.query(
      'UPDATE tb_user_default SET email = LOWER(email), updatedAt = updatedAt ' +
        'WHERE email COLLATE utf8mb4_bin <> LOWER(email) COLLATE utf8mb4_bin',
    );
  }

  public async down(): Promise<void> {
    // No-op: the original letter case is not kept, and no code depends on it.
  }
}
