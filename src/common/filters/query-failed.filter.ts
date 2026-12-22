import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

/**
 * Nest logs an unexpected error with all its fields. For a failed query these
 * hold the SQL parameters: bank account numbers, password hashes, tokens.
 * Log only the message, the stack and the query with its placeholders.
 */
@Catch(QueryFailedError)
export class QueryFailedFilter extends BaseExceptionFilter {
  catch(exception: QueryFailedError, host: ArgumentsHost): void {
    const safe = new Error(exception.message);
    safe.stack = exception.stack;
    super.catch(Object.assign(safe, { query: exception.query }), host);
  }
}
