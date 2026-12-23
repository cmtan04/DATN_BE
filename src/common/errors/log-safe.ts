import { QueryFailedError } from 'typeorm';

/**
 * The logger prints an error with all its fields. For a failed query these
 * hold the SQL parameters: bank account numbers, password hashes, tokens.
 * Keep only the message, the stack and the query with its placeholders.
 * MySQL quotes the value of a duplicate key in the message, so hide that too.
 */
export function logSafe(error: unknown): unknown {
  if (!(error instanceof QueryFailedError)) return error;
  const hide = (text = '') =>
    text.replace(
      /Duplicate entry '.*' for key/gs,
      "Duplicate entry '…' for key",
    );
  const safe = new Error(hide(error.message));
  safe.stack = hide(error.stack);
  return Object.assign(safe, { query: error.query });
}
