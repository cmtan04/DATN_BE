import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { STATUS_CODES } from 'http';
import { ErrorCode, ERRORS } from '../errors/error-catalog';
import { logSafe } from '../errors/log-safe';

const FALLBACK: Record<number, ErrorCode | undefined> = {
  401: 'AUTH_REQUIRED',
  403: 'AUTH_FORBIDDEN',
  404: 'COMMON_NOT_FOUND',
  413: 'UPLOAD_TOO_LARGE',
  429: 'COMMON_TOO_MANY_REQUESTS',
};

/** Body parsers throw plain errors that carry a status, such as 413. */
const statusOf = (exception: unknown): number => {
  if (exception instanceof HttpException) return exception.getStatus();
  const status = (exception as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 600
    ? status
    : 500;
};

/**
 * Errors from appError() go out as they are. Anything else (Nest itself, a
 * failed query, a bug) gets a code and a message by its status: its own text
 * is for the log only.
 */
@Catch()
export class AppExceptionFilter extends BaseExceptionFilter {
  private readonly log = new Logger('ExceptionsHandler');

  catch(exception: unknown, host: ArgumentsHost): void {
    const status = statusOf(exception);
    const response =
      exception instanceof HttpException ? exception.getResponse() : null;
    const body = typeof response === 'object' ? response : null;

    if (exception instanceof HttpException && body && 'code' in body) {
      if (status >= 500 && exception.cause)
        this.log.error(logSafe(exception.cause));
      return super.catch(exception, host);
    }

    if (status >= 500) this.log.error(logSafe(exception));
    const code =
      FALLBACK[status] ??
      (status < 500 ? 'COMMON_BAD_REQUEST' : 'COMMON_INTERNAL');
    super.catch(
      // eslint-disable-next-line no-restricted-syntax -- one code, many statuses
      new HttpException(
        {
          error: STATUS_CODES[status],
          ...body,
          statusCode: status,
          code,
          message: ERRORS[code][1],
        },
        status,
      ),
      host,
    );
  }
}
