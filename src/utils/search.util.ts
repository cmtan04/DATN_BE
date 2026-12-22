/**
 * After a LIKE pattern: ignores case and accents whatever the column collation
 * is. TiDB creates columns as utf8mb4_bin, which would match exactly.
 */
export const ANY_CASE = 'COLLATE utf8mb4_unicode_ci';
