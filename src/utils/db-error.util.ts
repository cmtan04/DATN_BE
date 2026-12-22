import { QueryFailedError } from 'typeorm';

export const isDuplicateKey = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY';
