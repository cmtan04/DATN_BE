import { QueryFailedError } from 'typeorm';

export const isDuplicateKey = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY';

/** For logs: the message itself may hold personal data. */
export const errorName = (error: unknown): string =>
  (error as { code?: string } | null)?.code ??
  (error instanceof Error ? error.name : 'unknown');
