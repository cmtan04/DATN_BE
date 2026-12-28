import { Repository } from 'typeorm';

/**
 * Makes writers of a small table take turns until their transaction ends, so
 * "look, then insert" cannot store the same name twice. Use READ COMMITTED.
 * ponytail: does nothing while the table is empty; a unique index would.
 */
export async function lockFirstRow<T extends { id: number }>(
  repository: Repository<T>,
): Promise<void> {
  await repository
    .createQueryBuilder('row')
    .select('row.id')
    .orderBy('row.id', 'ASC')
    .limit(1)
    .setLock('pessimistic_write')
    .getOne();
}
